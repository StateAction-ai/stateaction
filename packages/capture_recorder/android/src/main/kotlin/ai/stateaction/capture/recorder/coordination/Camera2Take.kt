package ai.stateaction.capture.recorder.coordination

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import ai.stateaction.capture.recorder.data.Camera2EvidenceFile
import ai.stateaction.capture.recorder.data.H264CaptureWriter
import ai.stateaction.capture.recorder.data.MCAPWriter
import ai.stateaction.capture.recorder.data.h264.CaptureProtocol
import ai.stateaction.capture.recorder.data.h264.H264Evidence
import ai.stateaction.capture.recorder.encoding.H264AccessUnit
import ai.stateaction.capture.recorder.encoding.H264RgbEncoder
import ai.stateaction.capture.recorder.finalization.AtomicFiles
import ai.stateaction.capture.recorder.finalization.BoundedPhaseRunner
import ai.stateaction.capture.recorder.finalization.CaptureOutcomePolicy
import ai.stateaction.capture.recorder.finalization.FinalizationBudget
import ai.stateaction.capture.recorder.finalization.FinalizationJournal
import ai.stateaction.capture.recorder.finalization.FinalizationPhase
import ai.stateaction.capture.recorder.finalization.RecoveryScanner
import ai.stateaction.capture.recorder.sensors.Camera2Motion
import ai.stateaction.capture.recorder.sensors.MotionSensorKind
import ai.stateaction.capture.recorder.session.Camera2Capabilities
import ai.stateaction.capture.recorder.session.Camera2Frame
import ai.stateaction.capture.recorder.session.Camera2Session
import ai.stateaction.capture.recorder.session.UltrawideDiscovery
import ai.stateaction.capture.source_integrity.AndroidFdOps
import ai.stateaction.capture.source_integrity.ConfinedFdHasher
import org.json.JSONObject
import java.io.File
import java.util.TreeMap
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.roundToLong

internal class Camera2Take(
    private val context: Context,
    private val camera: Camera2Session,
    val directory: File,
    val recordingId: String,
    private val displayRotation: Int,
    private val mountEvidence: Map<String, Any?>,
) {
    private val route = checkNotNull(camera.route)
    private val lensFacts = camera.capabilities.lenses(route)
    private val previewLensId = camera.lastFrame?.physicalId ?: route.physicalId ?: route.cameraId
    private val calibrationSource = if (lensFacts.filter { it["physical_camera_id"] == previewLensId }.any { lens ->
        listOf("intrinsics", "distortion", "radial_distortion", "pose_rotation_xyzw", "pose_translation_m").any { lens[it] != null }
    }) "factory_metadata" else "none"
    private val pickedProfile = Camera2Capabilities.profile(route.raster, camera.capabilities.simulation)
    private val cameraInfo = checkNotNull(camera.capabilities.characteristics(route.cameraId))
    private val physicalOutput = route.strategy == UltrawideDiscovery.Strategy.PHYSICAL_OUTPUT
    private val clockCamera = if (physicalOutput) {
        checkNotNull(camera.capabilities.characteristics(checkNotNull(route.physicalId)))
    } else cameraInfo
    private val cameraRealtime = clockCamera.get(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE) ==
        CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME
    private val rgbClock = if (cameraRealtime) H264Evidence.CAMERA_CLOCK else "android.camera.sensor_timestamp_unknown"
    private val anchor = anchor()
    private val container = MCAPWriter()
    private val containerFile = File(directory, "session_data_" + directory.name.removePrefix("session_") + ".mcap")
    private lateinit var journal: FinalizationJournal
    private lateinit var encoder: H264RgbEncoder
    private lateinit var sidecar: Camera2EvidenceFile
    private lateinit var motion: Camera2Motion
    private lateinit var writerThread: HandlerThread
    private lateinit var writer: Handler
    private lateinit var rgb: H264CaptureWriter
    private val phases = BoundedPhaseRunner()
    private val encoderCloseClaimed = AtomicBoolean()
    @Volatile private var abandoned = false

    private val writerFailure = AtomicReference<String?>(null)
    private val pendingWrites = AtomicInteger()
    private val pendingBytes = AtomicLong()
    private val frames = TreeMap<Long, Camera2Frame>()
    private val accessUnits = TreeMap<Long, H264AccessUnit>()
    private var retainedUnitBytes = 0L
    private var nextSourceFrame = 0L
    private var outSequence = 0
    private var firstRawPts = -1L
    private var firstWrittenNs = 0L
    private var lastWrittenNs = 0L
    private var lastCameraNs = 0L
    private var lastFrameMappingNs = 0L
    private var firstClockOffsetNs: Long? = null
    private val appliedClockOffsetNs get() = if (cameraRealtime) 0L else firstClockOffsetNs
    private var leastCallbackOffsetNs: Long? = null
    private var largestCallbackOffsetNs: Long? = null
    private var lensFailures = 0
    private var sourceDrops = 0
    private var unmatchedEncoderSamples = 0
    private var discardedAfterEncoderGap = 0
    private var gapIntervals = 0L
    private var lastWrittenForCadenceNs = 0L
    private val written = AtomicInteger()
    private val imuCount = AtomicLong()
    private val captureCadence = TimestampRange()
    private val encodedCadence = TimestampRange()
    private val startedElapsed = SystemClock.elapsedRealtime()
    @Volatile private var drainingMotion = true
    val framesWritten get() = written.get()
    val error get() = writerFailure.get()
    val resolution get() = route.raster.width.toString() + "x" + route.raster.height
    val durationMs get() = (SystemClock.elapsedRealtime() - startedElapsed).coerceAtLeast(0)

    private val drainTask = object : Runnable {
        override fun run() {
            if (!drainingMotion) return
            try { drainMotion(false) } catch (error: Throwable) { fail(error) }
            if (drainingMotion) writer.postDelayed(this, 15)
        }
    }

    fun start() {
        journal = FinalizationJournal.begin(directory, recordingId)
        encoder = H264RgbEncoder(pickedProfile, ::onAccessUnit, surfaceInput = true)
        sidecar = Camera2EvidenceFile(directory)
        motion = Camera2Motion(context)
        writerThread = HandlerThread("CaptureWriter").apply { start() }
        writer = Handler(writerThread.looper)
        rgb = H264CaptureWriter(container, profile(), H264Evidence.clocks(recordingId, anchor, rgbClock, cameraRealtime),
            { name -> context.assets.open("stateaction/capture/" + name).use { it.readBytes() } },
            { anchor.map(SystemClock.elapsedRealtimeNanos()) })
        check(container.open(containerFile, profile = "", library = "stateaction/capture_recorder"))
        rgb.open()
        sidecar.write(mapOf(
            "kind" to "session", "schema" to Camera2EvidenceFile.SCHEMA, "recording_id" to recordingId,
            "source" to "camera2_ultrawide", "pose_source" to "none", "pose_status" to "not_recorded",
            "simulation" to pickedProfile.simulation, "camera_timestamp_source" to if (cameraRealtime) "realtime" else "unknown",
            "logical_camera_id" to route.cameraId, "requested_zoom_ratio" to route.zoom,
            "logical_active_array" to Camera2Capabilities.coordinates(cameraInfo.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)),
            "width" to route.raster.width, "height" to route.raster.height, "display_rotation_cw" to displayRotation,
            "physical_lenses" to lensFacts, "imu_clock_id" to "android.elapsed_realtime",
            "selection_strategy" to route.strategy.name.lowercase(), "discovery_attempts" to camera.attemptReport(),
            "configured_fps" to route.raster.fps, "calibration_source" to calibrationSource,
            "calibration_state" to if (calibrationSource == "factory_metadata") "unverified" else "none",
            "mount_check" to mountEvidence,
        ))
        motion.start()
        check(writer.post(drainTask))
        camera.start(checkNotNull(encoder.cameraInput), ::capture)
    }

    fun pause() {
        camera.suspendVideo(3_000)
        lastWrittenForCadenceNs = 0
    }

    fun resume() = camera.resume(::capture)

    /** Called on the camera thread. It never waits for storage. */
    private fun capture(frame: Camera2Frame) {
        if (abandoned) return
        try {
            val timestamp = frame.encoderTimestampNs(physicalOutput)
            check(timestamp > lastCameraNs) { "Regressing Camera2 sensor timestamp" }
            lastCameraNs = timestamp
            captureCadence.record(timestamp)
            val offset = frame.callbackNs - timestamp
            firstClockOffsetNs = firstClockOffsetNs ?: offset
            leastCallbackOffsetNs = minOf(leastCallbackOffsetNs ?: offset, offset)
            largestCallbackOffsetNs = maxOf(largestCallbackOffsetNs ?: offset, offset)
            if (frame.lensLabel == "unverified") {
                lensFailures++
                writerFailure.compareAndSet(null, "The active camera is no longer verified as ultrawide.")
            }
            val pts = timestamp / 1000
            check(frames.put(pts, frame) == null) { "Two Camera2 frames share one codec timestamp" }
            match()
            encoder.drain()
            match()
            check(frames.size <= 48) { "Camera-to-encoder identity queue exhausted" }
        } catch (error: Throwable) { fail(error) }
    }

    private fun onAccessUnit(unit: H264AccessUnit) {
        if (abandoned) return
        retainedUnitBytes += unit.bytes.size
        check(accessUnits.size < 48 && retainedUnitBytes <= MAX_WRITER_BYTES) { "Encoder-to-camera identity queue exhausted" }
        check(accessUnits.put(unit.ptsUs, unit) == null) { "Encoder emitted a repeated timestamp" }
        match()
    }

    private fun match() {
        while (true) {
            val cameraEntry = frames.firstEntry() ?: return
            val unitEntry = accessUnits.firstEntry() ?: return
            val distanceUs = unitEntry.key - cameraEntry.key
            when {
                distanceUs < -1 -> {
                    check(camera.deviceLost) { "Encoder timestamp has no Camera2 capture result: " + unitEntry.key }
                    accessUnits.pollFirstEntry()
                    retainedUnitBytes -= unitEntry.value.bytes.size
                    unmatchedEncoderSamples++
                }
                distanceUs > 1 -> {
                    frames.pollFirstEntry()
                    emit(cameraEntry.value, null)
                }
                else -> {
                    frames.pollFirstEntry()
                    accessUnits.pollFirstEntry()
                    retainedUnitBytes -= unitEntry.value.bytes.size
                    if (unmatchedEncoderSamples == 0) {
                        emit(cameraEntry.value, unitEntry.value)
                    } else {
                        discardedAfterEncoderGap++
                        emit(cameraEntry.value, null, "camera_lost_encoder_gap")
                    }
                }
            }
        }
    }

    private fun emit(frame: Camera2Frame, unit: H264AccessUnit?, dropReason: String = "encoder_output_missing") {
        val sourceId = nextSourceFrame++
        val timestamp = frame.encoderTimestampNs(physicalOutput)
        val rawPts = timestamp / 1000
        if (firstRawPts == -1L) firstRawPts = rawPts
        val pts = rawPts - firstRawPts
        val elapsed = timestamp + checkNotNull(appliedClockOffsetNs)
        val mapped = anchor.map(elapsed)
        check(mapped > lastFrameMappingNs) { "Mapped Camera2 video time regressed" }
        lastFrameMappingNs = mapped
        val event = mapOf(
            "recording_id" to recordingId, "stream_id" to "rgb", "source_frame_id" to sourceId.toString(), "state" to "acquired",
            "native_timestamp_ns" to timestamp.toString(), "native_clock_id" to rgbClock,
            "mapped_capture_time_ns" to mapped.toString(), "clock_mapping_revision" to H264Evidence.MAPPING_REVISION,
            "calibration_id" to CAMERA2_CALIBRATION, "encoder_pts_us" to pts.toString(),
            "encoder_time_base" to CaptureProtocol.TIME_BASE,
            "native_timestamps" to mapOf("metadata_sensor_timestamp_ns" to timestamp.toString()),
        )
        val id = if (unit == null) -1 else outSequence++
        if (unit == null) {
            sourceDrops++
        } else {
            if (firstWrittenNs == 0L) firstWrittenNs = timestamp
            lastWrittenNs = timestamp
            encodedCadence.record(timestamp)
            if (lastWrittenForCadenceNs != 0L) {
                gapIntervals += maxOf(0L, ((timestamp - lastWrittenForCadenceNs) * route.raster.fps / 1e9).roundToLong() - 1L)
            }
            lastWrittenForCadenceNs = timestamp
        }
        enqueue(unit?.bytes?.size ?: 0) {
            rgb.frameEvent(event)
            rgb.frameEvent(event + ("state" to "submitted"))
            if (unit == null) {
                rgb.frameEvent(event + mapOf("state" to "dropped", "reason" to dropReason))
            } else {
                rgb.accessUnit(sourceId, mapped, pts, unit.bytes)
                sidecar.write(frame.evidence(sourceId, id, pts))
                written.incrementAndGet()
                if (id == 0) CaptureThumbnail.write(directory, route.raster, displayRotation, unit.bytes)
            }
        }
    }

    private fun enqueue(bytes: Int, action: () -> Unit) {
        if (abandoned) return
        val count = pendingWrites.incrementAndGet()
        val size = pendingBytes.addAndGet(bytes.toLong())
        if (count > MAX_WRITER_MESSAGES || size > MAX_WRITER_BYTES ||
            !writer.post {
                try { if (!abandoned) action() } catch (error: Throwable) { fail(error) }
                finally { pendingWrites.decrementAndGet(); pendingBytes.addAndGet(-bytes.toLong()) }
            }) {
            pendingWrites.decrementAndGet()
            pendingBytes.addAndGet(-bytes.toLong())
            error("Bounded capture writer queue exhausted")
        }
    }

    private fun drainMotion(all: Boolean) {
        do {
            val batch = motion.drain()
            if (batch.isEmpty()) return
            batch.forEach { sample ->
                sidecar.write(sample.row())
                sample.state.written++
            }
            imuCount.addAndGet(batch.size.toLong())
            val (resolved, failure) = rgb.motionEvents(batch.mapNotNull { it.calibratedMotion() }, anchor::map)
            if (resolved.failed.isNotEmpty()) throw (failure ?: IllegalStateException("Unresolved raw IMU samples"))
        } while (all)
    }

    private fun phaseOnWriter(name: String, budget: FinalizationBudget, action: () -> Unit) {
        val latch = CountDownLatch(1)
        var failure: Throwable? = null
        check(writer.post { try { action() } catch (error: Throwable) { failure = error } finally { latch.countDown() } })
        check(latch.await(budget.phaseTimeoutMs(name, FinalizationBudget.WRITER_BARRIER_CAP_MS), TimeUnit.MILLISECONDS)) {
            "Capture writer did not complete " + name
        }
        failure?.let { throw it }
    }

    private fun drainEncoder(budget: FinalizationBudget) {
        phases.run(budget, "encoder", FinalizationBudget.ENCODER_EOS_CAP_MS) { token ->
            if (!encoderCloseClaimed.compareAndSet(false, true)) return@run
            try {
                if (token.cancelled) return@run
                encoder.finish(budget.phaseTimeoutMs("encoder_eos", FinalizationBudget.ENCODER_EOS_CAP_MS))
                if (token.cancelled) return@run
                match()
                if (accessUnits.isNotEmpty()) {
                    check(camera.deviceLost) { "Unmatched encoded Camera2 samples" }
                    unmatchedEncoderSamples += accessUnits.size
                    accessUnits.clear()
                    retainedUnitBytes = 0L
                }
                while (true) {
                    val frame = frames.pollFirstEntry()?.value ?: break
                    emit(frame, null)
                }
            } catch (error: Throwable) { fail(error) }
            finally { encoder.close() }
        }
    }

    fun finish(requestedStop: String?, paused: Boolean): Map<String, Any?> {
        val budget = FinalizationBudget(nowMs = SystemClock::elapsedRealtime)
        journal.advance(FinalizationPhase.STOPPING, stopReason = requestedStop)
        if (!paused) camera.suspendVideo(budget.phaseTimeoutMs("camera", 5_000))
        drainingMotion = false
        writer.removeCallbacks(drainTask)
        motion.stop()
        journal.advance(FinalizationPhase.DRAINING_ENCODER)
        val stopReason = CaptureOutcomePolicy.stopAfterEncoderDrain(requestedStop, { camera.deviceLost }) {
            drainEncoder(budget)
        }
        check(unmatchedEncoderSamples == 0 || stopReason == CaptureOutcomePolicy.CAMERA_LOST)
        val stoppedMs = durationMs
        val lensVerdict = if (pickedProfile.simulation) "simulation_only"
            else if (lensFailures == 0 && outSequence > 0) "verified_ultrawide" else "unverified"
        if (outSequence == 0) writerFailure.compareAndSet(null, "No video frames were encoded.")
        if (motion.overflow) writerFailure.compareAndSet(null, "The IMU writer did not retain all delivered samples.")
        var declaration: Map<String, Any?>? = null
        journal.advance(FinalizationPhase.CLOSING_CONTAINER, stopReason = stopReason)
        phaseOnWriter("container close", budget) {
            drainMotion(true)
            sidecar.finish(mapOf("kind" to "terminal", "frame_rows" to written.get().toString(), "lens_label" to lensVerdict,
                "sensors" to motion.terminal()))
            val accel = rgb.motionCount(MotionSensorKind.ACCEL)
            val gyro = rgb.motionCount(MotionSensorKind.GYRO)
            val plan = H264Evidence.SensorPlan(rgbClock, true, accel > 0L, gyro > 0L, false, false)
            val inventory = H264Evidence.inventory(plan, rgb.acquiredCount(), accel, gyro)
            val calibration = listOf(mapOf("calibration_id" to CAMERA2_CALIBRATION, "stream_id" to "rgb",
                "state" to "unknown", "model" to null))
            val (status, reason) = CaptureOutcomePolicy.closeFor(stopReason, error)
            rgb.close(status, reason, inventory.first, calibration)
            if (rgb.closeOutcome == "completed") declaration = rgb.sourceManifestEvidence()
            container.finish()
        }
        writerThread.quitSafely()
        val containerState = CaptureOutcomePolicy.containerState(container.containerDurable, containerFile)
        check(containerState == CaptureOutcomePolicy.CLOSED) { "MCAP close could not be verified" }
        val outcome = CaptureOutcomePolicy.captureOutcome(rgb.closeOutcome, stopReason, 0, error)
        return publish(budget, outcome, stopReason, stoppedMs, lensVerdict, declaration)
    }

    private fun publish(
        budget: FinalizationBudget, outcome: String, stopReason: String?, duration: Long, lensVerdict: String,
        declaration: Map<String, Any?>?,
    ): Map<String, Any?> {
        val token = UUID.randomUUID().toString()
        val fileList = listOf("source_mcap" to containerFile.name, "recorder_metadata" to "metadata.json",
            "recorder_metadata" to Camera2EvidenceFile.FILE_NAME)
        val close = declaration?.takeIf { outcome == "completed" }?.plus(mapOf(
            "schema" to "stateaction.native_source_close.v1", "recordingId" to recordingId, "finalizationToken" to token,
            "outcome" to "completed", "closeStatus" to "closed_clean", "eosDrained" to true,
            "footerClosed" to true, "unresolvedFrames" to 0, "durationMicros" to (duration * 1000).toString(),
            "files" to fileList.map { (role, path) -> mapOf("role" to role, "relativePath" to path, "required" to true) },
        ))
        val interruption = stopReason?.takeUnless { it == CaptureOutcomePolicy.DURATION_LIMIT }
        val recovery = CaptureOutcomePolicy.recoveryState(CaptureOutcomePolicy.CLOSED, outcome)
        val qualification = if (pickedProfile.simulation) "simulation_only" else "unqualified"
        val profileName = if (pickedProfile.simulation) "simulation_640x480_30fps" else "candidate_" + route.raster.label
        val stampedFps = if (firstWrittenNs != 0L && lastWrittenNs > firstWrittenNs)
            (written.get() - 1) * 1e9 / (lastWrittenNs - firstWrittenNs) else null
        val metadata = mapOf(
            "recording_id" to recordingId, "finalization_token" to token, "source_closure" to close,
            "session_duration_seconds" to duration / 1000.0, "total_video_frames_encoded" to written.get(),
            "total_imu_samples" to imuCount.get(), "rgb_codec" to "h264", "video_profile" to profileName,
            "qualification" to qualification, "capture_mode" to "camera2_ultrawide", "raw_imu" to "all_native_delivered_samples",
            "camera_lens" to mapOf("lens" to lensVerdict, "camera_id" to route.cameraId),
            "pose_source" to "none", "pose_status" to "not_recorded", "recording_rotation_cw" to displayRotation,
            "calibration_source" to calibrationSource,
            "mount_check" to mountEvidence, "capture_evidence" to mapOf("schema" to Camera2EvidenceFile.SCHEMA,
                "file" to Camera2EvidenceFile.FILE_NAME),
            "camera_clock" to mapOf("timestamp_source" to if (cameraRealtime) "realtime" else "unknown",
                "relation_to_imu" to if (cameraRealtime) "same_domain" else "estimated_callback_offset",
                "applied_camera_to_elapsed_offset_ns" to appliedClockOffsetNs?.toString(),
                "minimum_estimated_camera_to_elapsed_offset_ns" to if (cameraRealtime) null else leastCallbackOffsetNs?.toString(),
                "minimum_callback_minus_camera_ns" to leastCallbackOffsetNs?.toString(),
                "maximum_callback_minus_camera_ns" to largestCallbackOffsetNs?.toString()),
            "camera2_route" to mapOf("strategy" to route.strategy.name.lowercase(), "attempts" to camera.attemptReport(),
                "target_fps" to route.raster.fps, "raster" to resolution),
            "imu" to motion.terminal(), "h264_terminal" to mapOf("recording_id" to recordingId, "encoder" to encoder.identity(),
                "camera_sensor_frames" to nextSourceFrame,
                "capture_cadence" to cadence(captureCadence), "encoded_cadence" to cadence(encodedCadence), "estimated_missing_intervals" to gapIntervals,
                "unemitted_results" to sourceDrops, "unmatched_encoder_samples" to unmatchedEncoderSamples,
                "discarded_after_encoder_gap" to discardedAfterEncoderGap,
                "encoded_fps" to stampedFps, "unproven_lens_frames" to lensFailures),
            "container_state" to CaptureOutcomePolicy.CLOSED, "capture_outcome" to outcome, "recovery_state" to recovery,
            "finalization_complete" to (error == null), "capture_result_valid" to (error == null),
            "container_fsync" to true, "first_writer_error" to error, "interruption_reason" to interruption,
            "stop_reason" to (stopReason ?: "user_requested"),
            "upload_admission" to "not_evaluated_by_recorder",
        )
        journal.advance(FinalizationPhase.FINALIZING_METADATA, containerState = CaptureOutcomePolicy.CLOSED, captureOutcome = outcome)
        val identity = phases.run(budget, "seal metadata", FinalizationBudget.METADATA_CAP_MS) { task ->
            check(!task.cancelled)
            val metadataFile = File(directory, "metadata.json")
            AtomicFiles.write(metadataFile, CaptureProtocol.json(metadata).toByteArray())
            fun tokenMatches(bytes: ByteArray) = JSONObject(bytes.toString(Charsets.UTF_8)).getString("finalization_token") == token
            check(tokenMatches(metadataFile.readBytes()))
            if (close == null || task.cancelled) null else {
                val manifestIdentity = checkNotNull(container.finishedMcap?.identity)
                ConfinedFdHasher(AndroidFdOps()).snapshotClose(directory.canonicalPath, fileList.map { it.second },
                    token, mapOf(containerFile.name to manifestIdentity), ::tokenMatches)
            }
        }
        if (recovery == "quarantined" || (close != null && identity == null)) {
            RecoveryScanner.quarantine(directory, error ?: outcome, System.currentTimeMillis())
        } else {
            journal.advance(FinalizationPhase.FINALIZED, sourceIdentity = identity)
        }
        return mapOf(
            "success" to (error == null), "recordingStopped" to true, "outputDirectory" to directory.absolutePath,
            "sessionPath" to directory.absolutePath, "durationSeconds" to duration / 1000.0, "framesRecorded" to written.get(),
            "imuSamples" to imuCount.get(), "recordingResolution" to resolution, "recordingId" to recordingId,
            "rgbCodec" to "h264", "containerState" to CaptureOutcomePolicy.CLOSED, "captureOutcome" to outcome,
            "recoveryState" to recovery, "finalizationToken" to token, "sourceClosure" to close,
            "sourceIdentity" to identity?.toJson(), "error" to error, "interruptionReason" to interruption,
        )
    }

    fun abandon(error: Throwable) {
        abandoned = true
        fail(error)
        drainingMotion = false
        if (::motion.isInitialized) runCatching { motion.stop() }
        val close = Runnable {
            if (::sidecar.isInitialized) runCatching { sidecar.abort() }
            runCatching { container.finish() }
        }
        if (::writer.isInitialized) {
            writer.removeCallbacks(drainTask)
            writer.post(close)
        } else {
            close.run()
        }
        if (::writerThread.isInitialized) writerThread.quitSafely()
        if (::encoder.isInitialized && encoderCloseClaimed.compareAndSet(false, true)) {
            runCatching { encoder.close() }
        }
        runCatching { RecoveryScanner.quarantine(directory, error.message.orEmpty(), System.currentTimeMillis()) }
    }

    fun fail(error: Throwable) {
        writerFailure.compareAndSet(null, error.message ?: error.javaClass.simpleName)
    }

    private fun cadence(range: TimestampRange): Map<String, Any?> = mapOf(
        "samples" to range.count, "first_ns" to range.startOrZero().toString(),
        "last_ns" to range.endOrZero().toString(), "span_ns" to range.durationNsOrZero().toString(),
    )

    private fun profile() = buildMap<String, Any?> {
        put("recording_id", recordingId)
        put("rgb_profile", pickedProfile.name)
        put("qualification", if (pickedProfile.simulation) "simulation_only" else "unqualified")
        if (pickedProfile.simulation) put("mapped_timeline_semantics", "simulation_transport_only")
        put("encoder", mapOf("codec" to "h264", "profile" to "main", "name" to encoder.codecName,
            "hardware" to encoder.hardware, "width" to pickedProfile.width, "height" to pickedProfile.height,
            "fps" to pickedProfile.fps, "bitrate" to pickedProfile.bitrate, "b_frames" to 0, "idr_interval_seconds" to 1))
    }

    companion object {
        private const val CAMERA2_CALIBRATION = "rgb_camera2_calibration_unqualified"
        private const val MAX_WRITER_MESSAGES = 128
        private const val MAX_WRITER_BYTES = 16L * 1024 * 1024
        private fun anchor(): H264Evidence.Anchor {
            val before = SystemClock.elapsedRealtimeNanos()
            val epoch = System.currentTimeMillis() * 1_000_000L
            return H264Evidence.Anchor(before, epoch, SystemClock.elapsedRealtimeNanos())
        }
    }
}
