package ai.stateaction.capture.recorder

import android.app.Activity
import android.content.Intent
import android.hardware.camera2.CameraCharacteristics
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.SystemClock
import io.flutter.view.TextureRegistry
import ai.stateaction.capture.recorder.coordination.Camera2Take
import ai.stateaction.capture.recorder.data.h264.CaptureProtocol
import ai.stateaction.capture.recorder.finalization.CaptureOutcomePolicy
import ai.stateaction.capture.recorder.finalization.CaptureResourceGuard
import ai.stateaction.capture.recorder.finalization.RecoveryScanner
import ai.stateaction.capture.recorder.session.Camera2Capabilities
import ai.stateaction.capture.recorder.session.Camera2Session
import ai.stateaction.capture.recorder.session.MountCheck
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

/** Entry point for the Android collector. Ready means a verified Camera2 preview is producing frames. */
internal class Camera2Recorder(
    private val activity: Activity,
    private val textures: TextureRegistry,
) : CaptureRecorder {
    @Volatile private var state = CaptureRecordingState.UNINITIALIZED
    @Volatile private var message: String? = null
    @Volatile private var errorCode: String? = null
    @Volatile private var interruption: String? = null
    @Volatile private var take: Camera2Take? = null
    @Volatile private var mountCheck: MountCheck? = null
    private var previewTexture: TextureRegistry.SurfaceProducer? = null
    private var cameraThread: HandlerThread? = null
    @Volatile private var session: Camera2Session? = null
    private val power = activity.getSystemService(PowerManager::class.java)
    private val serviceIntent = Intent(activity, Camera2CaptureService::class.java)
    private var resourceCheckAt = 0L
    @Volatile private var simulation = false
    @Volatile private var lastAttempts: List<Map<String, String>> = emptyList()

    override fun initializeSession(arguments: Any?): Map<String, Any?> {
        if (state in setOf(CaptureRecordingState.INITIALIZING, CaptureRecordingState.READY)) return getRecordingState()
        if (Build.VERSION.SDK_INT < 33) {
            state = CaptureRecordingState.ERROR
            return error("android_version", "Ultrawide recording requires Android 13 or newer.")
        }
        if (state == CaptureRecordingState.ERROR) disposeSession()
        simulation = (arguments as? Map<*, *>)?.get("h264SimulationMode") == true
        state = CaptureRecordingState.INITIALIZING
        message = null
        errorCode = null
        return try {
            val texture = textures.createSurfaceProducer()
            previewTexture = texture
            val thread = HandlerThread("CaptureCamera2").apply { start() }
            cameraThread = thread
            val capability = Camera2Capabilities(activity, simulation)
            val opened = Camera2Session(capability, texture, Handler(thread.looper), {
                if (take == null && state != CaptureRecordingState.DISPOSED) state = CaptureRecordingState.READY
            }, { code, reason ->
                if (state != CaptureRecordingState.DISPOSED) {
                    errorCode = code
                    message = reason
                    val active = take
                    if (active == null) {
                        state = CaptureRecordingState.ERROR
                    } else if (code == "camera_disconnected" || code == "camera_error") {
                        interruption = CaptureOutcomePolicy.CAMERA_LOST
                    } else {
                        active.fail(IllegalStateException(reason))
                    }
                    android.util.Log.w("CaptureCamera2", CaptureProtocol.json(capability.report() + mapOf(
                        "reason" to code, "attempts" to session?.attemptReport(),
                    )))
                }
            })
            session = opened
            opened.discover()
            getRecordingState()
        } catch (error: Exception) {
            state = CaptureRecordingState.ERROR
            error("camera_setup_error", error.message ?: "The camera could not be opened.")
        }
    }

    override fun startRecording(arguments: Any?): Map<String, Any?> {
        if (state != CaptureRecordingState.READY) return error("preview_not_ready", "Wait for the ultrawide preview before recording.")
        val camera = session ?: return error("preview_not_ready", "Open the ultrawide preview again.")
        val route = camera.route ?: return error("ultrawide_unverified", "This phone does not expose a verified ultrawide camera.")
        if (!simulation && camera.lastFrame?.lensLabel != "verified_ultrawide") {
            return error("ultrawide_unverified", "The ultrawide lens could not be verified. Reopen the camera and try again.")
        }
        val values = arguments as? Map<*, *>
        val recordingId = values?.get("recordingId") as? String ?: UUID.randomUUID().toString()
        if (!runCatching { UUID.fromString(recordingId).toString() == recordingId }.getOrDefault(false)) {
            return error("recording_identity", "The recording identity is invalid.")
        }
        val root = File(activity.getExternalFilesDir(null), "ar_sessions")
        if (!root.isDirectory && !root.mkdirs()) return error("storage_unavailable", "The recording folder is unavailable.")
        if (root.usableSpace <= CaptureResourceGuard.FINALIZATION_RESERVE_BYTES * 2) {
            return error("low_storage", "Insufficient storage to start recording.")
        }
        runCatching { RecoveryScanner.scan(root, SystemClock::elapsedRealtime, System::currentTimeMillis) }
        val stamp = SimpleDateFormat("yyyyMMdd_HHmmss_SSS", Locale.US).format(Date())
        val directory = File(root, "session_" + stamp + "_" + recordingId.take(8))
        if (!directory.mkdir()) return error("storage_unavailable", "The recording folder could not be created.")
        interruption = null
        resourceCheckAt = 0
        message = null
        errorCode = null
        try {
            activity.startForegroundService(serviceIntent)
            val mountEvidence = mountCheck?.atStart() ?: MountCheck.skipped() + mapOf(
                "timestamp_elapsed_ns" to SystemClock.elapsedRealtimeNanos().toString(), "user_override" to true,
            )
            camera.prepareRecording()
            val started = Camera2Take(activity, camera, directory, recordingId, sensorToDisplayDegrees(),
                mountEvidence)
            take = started
            started.start()
            state = CaptureRecordingState.RECORDING
            mountCheck?.firstSecondsIfActive()
            return getRecordingState() + mapOf("outputDirectory" to directory.absolutePath, "recordingId" to recordingId,
                "cameraResolution" to route.raster.label.substringBefore('_'))
        } catch (failure: Throwable) {
            activity.stopService(serviceIntent)
            mountCheck?.close()
            mountCheck = null
            runCatching { camera.stopFailedVideo() }
            take?.abandon(failure)
            take = null
            state = CaptureRecordingState.INITIALIZING
            camera.restorePreview()
            return error("recording_start_failed", failure.message ?: "The ultrawide recording could not start.")
        }
    }

    override fun pauseRecording(): Map<String, Any?> {
        val active = take ?: return error("no_recording", "There is no active recording.")
        if (state != CaptureRecordingState.RECORDING) return error("not_recording", "The recording is already paused.")
        return runCatching { active.pause(); state = CaptureRecordingState.PAUSED; getRecordingState() }
            .getOrElse { error("pause_failed", it.message ?: "Could not pause the camera.") }
    }

    override fun resumeRecording(): Map<String, Any?> {
        val active = take ?: return error("no_recording", "There is no active recording.")
        if (state != CaptureRecordingState.PAUSED) return error("not_paused", "The recording is already running.")
        return runCatching { active.resume(); state = CaptureRecordingState.RECORDING; getRecordingState() }
            .getOrElse { error("resume_failed", it.message ?: "Could not resume the camera.") }
    }

    @Synchronized override fun stopRecording(): Map<String, Any?> = finish(cancelled = false)

    @Synchronized override fun cancelRecording(): Map<String, Any?> = finish(cancelled = true)

    private fun finish(cancelled: Boolean, restorePreview: Boolean = true): Map<String, Any?> {
        val active = take ?: return error("no_recording", "There is no active recording.")
        val paused = state == CaptureRecordingState.PAUSED
        state = CaptureRecordingState.STOPPING
        mountCheck?.close()
        mountCheck = null
        return try {
            val result = active.finish(if (cancelled) "user_cancelled" else interruption, paused)
            take = null
            state = CaptureRecordingState.INITIALIZING
            if (restorePreview) session?.restorePreview()
            if (cancelled) {
                // This is only the exact session that the user explicitly discarded.
                check(active.directory.deleteRecursively()) { "Could not discard this take." }
                return getRecordingState() + mapOf("recordingCancelled" to true)
            }
            getRecordingState() + result
        } catch (failure: Throwable) {
            val camera = session
            runCatching { camera?.stopFailedVideo() }
            active.abandon(failure)
            take = null
            state = CaptureRecordingState.INITIALIZING
            if (restorePreview) camera?.restorePreview()
            error("stop_failed", failure.message ?: "Could not finish recording.") + mapOf(
                "recordingStopped" to true, "diagnosticsDirectory" to active.directory.absolutePath,
            )
        } finally {
            interruption = null
            activity.stopService(serviceIntent)
        }
    }

    @Synchronized override fun disposeSession() {
        if (take != null) {
            interruption = "session_interrupted"
            finish(cancelled = false, restorePreview = false)
        }
        state = CaptureRecordingState.DISPOSED
        mountCheck?.close()
        mountCheck = null
        session?.let { lastAttempts = it.attemptReport(); it.release() }
        session = null
        cameraThread?.quitSafely()
        cameraThread = null
        val texture = previewTexture
        previewTexture = null
        if (texture != null) activity.runOnUiThread { texture.release() }
    }

    override fun checkCaptureAvailability() = mapOf("supported" to (Build.VERSION.SDK_INT >= 33))

    fun deviceCapabilityReport(): String = CaptureProtocol.json(Camera2Capabilities(activity, false).report() +
        mapOf("minimum_recording_api" to 33, "attempts" to (session?.attemptReport() ?: lastAttempts),
            "last_error" to errorCode))

    override fun getRecordingState(): Map<String, Any?> {
        val camera = session
        val route = camera?.route
        val frame = camera?.lastFrame
        val active = take
        val now = SystemClock.elapsedRealtime()
        if (active != null && now >= resourceCheckAt) {
            resourceCheckAt = now + 1_000
            val resource = CaptureResourceGuard.evaluate(active.directory.usableSpace, power.currentThermalStatus)
            if (interruption == null) {
                if (resource is CaptureResourceGuard.Decision.Stop) interruption = resource.reason
                else if (active.durationMs >= 2 * 60 * 60 * 1000L - 45_000L) interruption = CaptureOutcomePolicy.DURATION_LIMIT
            }
        }
        val orientation = sensorToDisplayDegrees()
        val previewRotation = if (previewTexture?.handlesCropAndRotation() == false) orientation else 0
        val raster = route?.raster
        val resolution = raster?.let { it.width.toString() + "x" + it.height }
        val previewWidth = if (orientation % 180 == 0) raster?.width else raster?.height
        val previewHeight = if (orientation % 180 == 0) raster?.height else raster?.width
        val fallback = raster != null && !simulation && raster.label != "1920x1080_30fps"
        return mapOf(
            "success" to (state != CaptureRecordingState.ERROR), "state" to state.name,
            "textureId" to previewTexture?.id(), "isRecording" to (state == CaptureRecordingState.RECORDING),
            "isPaused" to (state == CaptureRecordingState.PAUSED), "isFinalizationInProgress" to (state == CaptureRecordingState.STOPPING),
            "frameCount" to active?.framesWritten, "depthSupported" to false, "cameraResolution" to resolution,
            "recordingResolution" to resolution, "previewWidth" to previewWidth, "previewHeight" to previewHeight,
            "previewRotation" to previewRotation, "trackingState" to "STOPPED",
            "cameraId" to route?.cameraId, "cameraPhysicalId" to frame?.physicalId,
            "cameraLens" to when (frame?.lensLabel) {
                "verified_ultrawide" -> "ultrawide"
                "simulation_only" -> "simulation"
                "unverified" -> "unverified"
                else -> null
            },
            "poseSource" to "none", "poseStatus" to "not_recorded",
            "mountCheck" to mountCheck?.latest(), "mountReminder" to (mountCheck?.recordingReminder() == true),
            "isLowQualityMode" to fallback, "lowQualityReason" to if (fallback) "encoder_ladder" else null,
            "error" to (message ?: active?.error), "errorCode" to errorCode,
            "captureStopReason" to active?.let { interruption ?: it.error?.let { "capture_failed" } },
        )
    }

    fun checkMount(): Boolean {
        if (state != CaptureRecordingState.READY) return false
        val check = mountCheck ?: MountCheck(activity).also { mountCheck = it }
        check.begin(::mountInput)
        return true
    }

    private fun mountInput(): MountCheck.Input? {
        val camera = session ?: return null
        val raster = camera.route?.raster ?: return null
        val preview = camera.previewSurface ?: return null
        val sensor = sensorOrientation()
        val display = (activity.display?.rotation ?: 0) * 90
        return MountCheck.Input(preview, raster.width, raster.height, sensor, Math.floorMod(sensor - display, 360), display)
    }

    private fun sensorOrientation(): Int {
        val camera = session ?: return 0
        val route = camera.route ?: return 0
        return (camera.lastFrame?.physicalId?.let(camera.capabilities::characteristics)
            ?: camera.capabilities.characteristics(route.cameraId))
            ?.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 0
    }

    private fun sensorToDisplayDegrees(): Int =
        Math.floorMod(sensorOrientation() - ((activity.display?.rotation ?: 0) * 90), 360)

    private fun error(code: String, reason: String): Map<String, Any?> {
        errorCode = code
        message = reason
        return getRecordingState() + mapOf("success" to false, "error" to reason, "errorCode" to code)
    }
}
