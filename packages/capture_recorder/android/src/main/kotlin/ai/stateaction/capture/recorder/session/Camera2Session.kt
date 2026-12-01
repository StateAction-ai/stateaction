package ai.stateaction.capture.recorder.session

import android.Manifest
import android.content.pm.PackageManager
import android.hardware.camera2.CameraAccessException
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.TotalCaptureResult
import android.hardware.camera2.params.OutputConfiguration
import android.hardware.camera2.params.SessionConfiguration
import android.os.Handler
import android.os.SystemClock
import ai.stateaction.capture.recorder.encoding.H264RgbEncoder
import android.view.Surface
import io.flutter.view.TextureRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** The camera thread owns all session, request and capture callbacks. */
internal class Camera2Session(
    val capabilities: Camera2Capabilities,
    private val texture: TextureRegistry.SurfaceProducer,
    private val worker: Handler,
    private val onReady: (UltrawideDiscovery.Route) -> Unit,
    private val onUnavailable: (String, String) -> Unit,
) {
    @Volatile private var preview: Surface? = null
    val previewSurface: Surface? get() = preview
    private val attempts = mutableListOf<Map<String, String>>()
    private var choices: Iterator<UltrawideDiscovery.Route>? = null
    private var camera: CameraDevice? = null
    @Volatile var deviceLost = false
        private set
    private var session: CameraCaptureSession? = null
    private var sequence = 0
    private var pendingStop: (() -> Unit)? = null
    private var videoSequence: Int? = null
    private var currentInput: Surface? = null
    private var frameSink: ((Camera2Frame) -> Unit)? = null
    private var isReleased = false
    private var configurationId = 0L
    private var trialEncoder: H264RgbEncoder? = null
    @Volatile var route: UltrawideDiscovery.Route? = null
        private set
    @Volatile var lastFrame: Camera2Frame? = null
        private set

    fun discover() {
        check(worker.post {
            try {
                choices = capabilities.routes().iterator()
                nextRoute()
            } catch (error: Exception) {
                unavailable(error)
            }
        })
    }

    private fun nextRoute() {
        if (isReleased) return
        if (capabilities.context.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            onUnavailable("camera_permission_denied", "Allow camera access to open the ultrawide preview.")
            return
        }
        val available = choices
        if (available == null || !available.hasNext()) {
            onUnavailable("ultrawide_route_rejected", "This phone does not expose an ultrawide recording stream that can be verified.")
            return
        }
        val candidate = available.next()
        val generation = ++sequence
        var complete = false
        var consecutiveProof = 0
        val rejected: (Throwable) -> Unit = { error ->
            if (!complete && sequence == generation && !isReleased) {
                complete = true
                abandon(candidate, error.javaClass.simpleName + ":" + (error.message ?: ""))
            }
        }
        worker.postDelayed({ rejected(IllegalStateException("waiting_for_verified_lens")) }, 6_000)
        try {
            texture.setSize(candidate.raster.width, candidate.raster.height)
            preview = texture.surface
            capabilities.manager.openCamera(candidate.cameraId, object : CameraDevice.StateCallback() {
                override fun onOpened(opened: CameraDevice) {
                    if (generation != sequence || isReleased) { opened.close(); return }
                    camera = opened
                    deviceLost = false
                    val trialSurface = try {
                        if (capabilities.simulation) null else {
                            val encoder = H264RgbEncoder(Camera2Capabilities.profile(candidate.raster), {}, surfaceInput = true)
                            trialEncoder = encoder
                            checkNotNull(encoder.cameraInput)
                        }
                    } catch (error: Exception) {
                        rejected(error)
                        return
                    }
                    configure(candidate, trialSurface, object : CameraCaptureSession.CaptureCallback() {
                        override fun onCaptureCompleted(value: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
                            if (generation != sequence || isReleased) return
                            try {
                                val frame = capabilities.result(candidate, result, SystemClock.elapsedRealtimeNanos())
                                lastFrame = frame
                                if (!complete) {
                                    consecutiveProof = if (frame.lensLabel != "unverified") consecutiveProof + 1 else 0
                                    if (consecutiveProof >= 5) {
                                        complete = true
                                        route = candidate
                                        recordAttempt(candidate, if (capabilities.simulation) "preview_verified" else "preview_and_encoder_streams_verified")
                                        onReady(candidate)
                                    }
                                }
                            } catch (error: Exception) { rejected(error) }
                        }
                    }, {}, rejected, feedEncoder = false)
                }
                override fun onDisconnected(opened: CameraDevice) {
                    if (sequence != generation || isReleased) { opened.close(); return }
                    if (complete) loseDevice("camera_disconnected", "The ultrawide camera disconnected.")
                    else {
                        opened.close()
                        rejected(IllegalStateException("camera_disconnected"))
                    }
                }
                override fun onError(opened: CameraDevice, error: Int) {
                    if (sequence != generation || isReleased) { opened.close(); return }
                    if (complete) loseDevice("camera_error", "The ultrawide camera stopped responding (error " + error + ").")
                    else {
                        opened.close()
                        rejected(IllegalStateException("Camera2 error " + error))
                    }
                }
            }, worker)
        } catch (_: SecurityException) {
            complete = true
            onUnavailable("camera_permission_denied", "Allow camera access to open the ultrawide preview.")
        } catch (error: Exception) { rejected(error) }
    }

    private fun loseDevice(code: String, reason: String) {
        deviceLost = true
        sequence++
        configurationId++
        camera?.close()
        camera = null
        session?.close()
        session = null
        lastFrame = null
        frameSink = null
        finishVideoSequence()
        closeTrialEncoder()
        onUnavailable(code, reason)
    }

    private fun recordAttempt(candidate: UltrawideDiscovery.Route, outcome: String) {
        synchronized(attempts) {
            attempts.add(mapOf("camera_id" to candidate.cameraId, "strategy" to candidate.strategy.name,
                "physical_id" to (candidate.physicalId ?: ""), "raster" to candidate.raster.label, "outcome" to outcome))
        }
    }

    fun attemptReport(): List<Map<String, String>> = synchronized(attempts) { attempts.toList() }

    private fun abandon(candidate: UltrawideDiscovery.Route, reason: String) {
        sequence++
        configurationId++
        recordAttempt(candidate, reason)
        session?.close()
        session = null
        closeTrialEncoder()
        camera?.close()
        camera = null
        worker.postDelayed(::nextRoute, 200)
    }

    private fun unavailable(error: Exception) {
        val failure = error as? UltrawideUnavailable
        onUnavailable(failure?.code ?: "camera_setup_error", failure?.message ?: "The camera could not be opened: " + error.message)
    }

    fun prepareRecording() {
        if (capabilities.simulation) return
        call("release the camera preflight encoder", 3_000) { done ->
            session?.close()
            session = null
            closeTrialEncoder()
            done(null)
        }
    }

    private fun closeTrialEncoder() {
        trialEncoder?.let { runCatching { it.close() } }
        trialEncoder = null
    }

    fun start(input: Surface, sink: (Camera2Frame) -> Unit) {
        call("configure camera and encoder", 6_000) { done ->
            val selected = checkNotNull(route)
            currentInput = input
            frameSink = sink
            configure(selected, input, takeCallbacks, { done(null) }, done)
        }
    }

    /** Wait for the old repeating sequence to finish before signalling MediaCodec EOS. */
    fun suspendVideo(timeoutMs: Long) {
        call("stop camera requests", timeoutMs) { done ->
            if (frameSink == null) { done(null); return@call }
            val configured = session
            if (configured == null) {
                frameSink = null
                done(null)
                return@call
            }
            pendingStop = { frameSink = null; done(null) }
            try {
                configured.stopRepeating()
            } catch (_: IllegalStateException) {
                loseDevice("camera_disconnected", "The ultrawide camera session closed.")
                return@call
            } catch (error: CameraAccessException) {
                if (error.reason != CameraAccessException.CAMERA_DISCONNECTED &&
                    error.reason != CameraAccessException.CAMERA_ERROR) throw error
                loseDevice("camera_disconnected", "The ultrawide camera stopped accepting requests.")
                return@call
            }
            worker.postDelayed({
                if (pendingStop != null && session == configured) {
                    runCatching { configured.abortCaptures() }
                }
            }, 750)
            worker.postDelayed({
                if (pendingStop != null && session == configured) configured.close()
            }, 1_500)
        }
    }

    fun resume(sink: (Camera2Frame) -> Unit) {
        call("resume camera requests", 3_000) { done ->
            frameSink = sink
            val selected = checkNotNull(route)
            val input = checkNotNull(currentInput)
            val configured = session
            if (configured == null) configure(selected, input, takeCallbacks, { done(null) }, done)
            else {
                repeat(selected, configured, input, takeCallbacks)
                done(null)
            }
        }
    }

    fun stopFailedVideo() {
        call("release a failed capture session", 3_000) { done ->
            configurationId++
            frameSink = null
            finishVideoSequence()
            session?.close()
            session = null
            currentInput = null
            done(null)
        }
    }

    fun restorePreview() {
        lastFrame = null
        check(worker.post {
            currentInput = null
            if (isReleased) return@post
            if (deviceLost) {
                route = null
                discover()
                return@post
            }
            val selected = route ?: return@post
            if (camera == null) return@post
            var consecutiveProof = 0
            var settled = false
            val reject: (Throwable) -> Unit = {
                if (!settled && !isReleased) {
                    settled = true
                    unavailable(IllegalStateException(it))
                }
            }
            val revision = configurationId + 1
            worker.postDelayed({
                if (revision == configurationId) reject(IllegalStateException("waiting_for_verified_lens"))
            }, 6_000)
            configure(selected, null, object : CameraCaptureSession.CaptureCallback() {
                override fun onCaptureCompleted(value: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
                    if (session != value || isReleased) return
                    try {
                        val frame = capabilities.result(selected, result, SystemClock.elapsedRealtimeNanos())
                        lastFrame = frame
                        if (!settled) {
                            consecutiveProof = if (frame.lensLabel == "unverified") 0 else consecutiveProof + 1
                            if (consecutiveProof >= 5) {
                                settled = true
                                onReady(selected)
                            }
                        }
                    } catch (failure: Exception) { reject(failure) }
                }
            }, {}, reject)
        })
    }

    private fun finishVideoSequence() {
        videoSequence = null
        val stop = pendingStop
        pendingStop = null
        stop?.invoke()
    }

    private val takeCallbacks = object : CameraCaptureSession.CaptureCallback() {
        override fun onCaptureSequenceCompleted(value: CameraCaptureSession, sequenceId: Int, frameNumber: Long) {
            if (videoSequence == sequenceId) finishVideoSequence()
        }

        override fun onCaptureSequenceAborted(value: CameraCaptureSession, sequenceId: Int) {
            if (videoSequence == sequenceId) finishVideoSequence()
        }

        override fun onCaptureCompleted(value: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
            val sink = frameSink ?: return
            try {
                val frame = capabilities.result(checkNotNull(route), result, SystemClock.elapsedRealtimeNanos())
                lastFrame = frame
                sink(frame)
            } catch (error: Exception) {
                onUnavailable("capture_result_error", "The camera did not supply a complete frame result.")
            }
        }
    }

    private fun configure(
        candidate: UltrawideDiscovery.Route, input: Surface?, callback: CameraCaptureSession.CaptureCallback,
        configured: () -> Unit, failed: (Throwable) -> Unit, feedEncoder: Boolean = true,
    ) {
        val generation = ++configurationId
        try {
            val state = object : CameraCaptureSession.StateCallback() {
                override fun onConfigured(value: CameraCaptureSession) {
                    if (isReleased || configurationId != generation) { value.close(); return }
                    session = value
                    try {
                        repeat(candidate, value, input.takeIf { feedEncoder }, callback)
                        configured()
                    } catch (error: Exception) { failed(error) }
                }

                override fun onConfigureFailed(value: CameraCaptureSession) {
                    value.close()
                    if (!isReleased && configurationId == generation) failed(IllegalStateException("stream_combination_rejected"))
                }

                override fun onReady(value: CameraCaptureSession) {
                    if (session == value && pendingStop != null && videoSequence == null) finishVideoSequence()
                }

                override fun onClosed(value: CameraCaptureSession) {
                    if (session == value) {
                        session = null
                        if (pendingStop != null) finishVideoSequence()
                    }
                }
            }
            val targets = listOfNotNull(checkNotNull(preview), input).map { surface ->
                OutputConfiguration(surface).apply {
                    if (candidate.strategy == UltrawideDiscovery.Strategy.PHYSICAL_OUTPUT) setPhysicalCameraId(candidate.physicalId)
                    if (surface == input) timestampBase = OutputConfiguration.TIMESTAMP_BASE_SENSOR
                }
            }
            checkNotNull(camera).createCaptureSession(
                SessionConfiguration(SessionConfiguration.SESSION_REGULAR, targets, worker::post, state),
            )
        } catch (error: Exception) { failed(error) }
    }

    private fun repeat(
        candidate: UltrawideDiscovery.Route, configured: CameraCaptureSession, input: Surface?,
        callback: CameraCaptureSession.CaptureCallback,
    ) {
        val device = checkNotNull(camera)
        val request = device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD)
        request.addTarget(checkNotNull(preview))
        input?.let(request::addTarget)
        candidate.zoom?.let { request.set(CaptureRequest.CONTROL_ZOOM_RATIO, it) }
        capabilities.fpsRange(candidate)?.let { request.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, it) }
        request.set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE, CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE_OFF)
        val id = configured.setRepeatingRequest(request.build(), callback, worker)
        if (input != null) videoSequence = id
    }

    private fun call(name: String, timeout: Long, start: ((Throwable?) -> Unit) -> Unit) {
        val complete = CountDownLatch(1)
        var failure: Throwable? = null
        fun settle(error: Throwable?) { failure = error; complete.countDown() }
        check(worker.post {
            try { check(!isReleased); start(::settle) } catch (error: Throwable) { settle(error) }
        }) { "Camera worker is closed" }
        if (!complete.await(timeout, TimeUnit.MILLISECONDS)) {
            throw IllegalStateException("Timed out waiting to " + name)
        }
        failure?.let { throw it }
    }

    fun release() {
        check(worker.post {
            isReleased = true
            sequence++
            configurationId++
            frameSink = null
            session?.close()
            closeTrialEncoder()
            camera?.close()
            session = null
            camera = null
            preview = null
        })
    }
}
