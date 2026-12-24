package ai.stateaction.capture.recorder.data

import ai.stateaction.capture.recorder.data.h264.AnnexB
import ai.stateaction.capture.recorder.data.h264.CaptureProtocol
import ai.stateaction.capture.recorder.data.h264.H264FrameLedger
import ai.stateaction.capture.recorder.data.h264.VideoWire
import ai.stateaction.capture.recorder.sensors.MotionSensorKind
import ai.stateaction.capture.recorder.sensors.RawMotionEvent

/**
 * Writes one `h264_mcap_v1` (or explicitly simulation-only) recording into an open [MCAPWriter] using exactly the
 * `stateaction.capture.v1.1` channel table: the JSON evidence topics, `/camera/rgb/video` and `/tracking/pose`.
 * Legacy CDR streams (JPEG, depth, point clouds, TF, device metrics) are never registered here; the portable
 * readers reject undeclared topics. Pure JVM code: tests replay it without a device.
 *
 * Callers serialize access (the recorder uses its single writer thread); every public method is synchronized
 * anyway so a late callback cannot interleave records.
 */
class H264CaptureWriter(
    private val mcap: MCAPWriter,
    profileInput: Map<String, Any?>,
    clocks: Map<String, Any?>,
    private val asset: (String) -> ByteArray,
    private val transportNow: () -> Long,
) {
    val profile: Map<String, Any?> = CaptureProtocol.profile(profileInput)
    val recordingId: String = profile.getValue("recording_id").toString()
    private val clocks: Map<String, Any?> = clocks + ("recording_id" to recordingId)
    private val ledger = H264FrameLedger(recordingId)
    private val channels = mutableMapOf<String, Int>()
    private val sequences = mutableMapOf<String, Int>()
    private val dropReasons = sortedMapOf<String, Long>()
    private var sensorEvents = 0L
    private var videoMessages = 0L
    private val motionCounts = MotionSensorKind.values().associateWith { 0L }.toMutableMap()
    private var opened = false
    var closed = false; private set
    var closeOutcome: String? = null; private set

    init {
        require(Regex(UUID).matches(recordingId)) { "recording_id must be a canonical lowercase UUID" }
        val streamClocks = this.clocks["stream_clocks"] as? Map<*, *> ?: error("Clocks.stream_clocks required")
        require(streamClocks["rgb"] is String) { "The rgb stream clock must be declared" }
    }

    @Synchronized fun open() {
        check(!opened) { "Capture evidence already opened" }
        val descriptor = asset("foxglove-compressed-video.desc")
        val video = mcap.addSchema("foxglove.CompressedVideo", "protobuf", descriptor)
        channels[CaptureProtocol.VIDEO] = mcap.addChannel(CaptureProtocol.VIDEO, "protobuf", video, emptyMap())
        val schemas = mutableMapOf<String, Int>()
        for ((topic, name) in JSON_TOPICS) {
            val schema = schemas.getOrPut(name) { mcap.addSchema("stateaction.capture.$name.v1", "jsonschema", asset("$name.schema.json")) }
            channels[topic] = mcap.addChannel(topic, "json", schema, emptyMap())
        }
        opened = true
        json(CaptureProtocol.PROFILE_TOPIC, profile)
        json(CaptureProtocol.CLOCKS, this.clocks)
    }

    /** acquired / submitted / dropped evidence; written events are produced only by [accessUnit]. */
    @Synchronized fun frameEvent(event: Map<String, Any?>) {
        checkOpen()
        ledger.validateEvent(event)
        json(CaptureProtocol.FRAMES, event)
        ledger.acceptEvent(event)
        if (event["state"] == "dropped") {
            val reason = event["reason"] as String
            dropReasons[reason] = (dropReasons[reason] ?: 0L) + 1
        }
    }

    /** One complete image access unit plus its `written` FrameEvent; returns the IDR flag. */
    @Synchronized fun accessUnit(sourceFrameId: Long, captureTimeNs: Long, encoderPtsUs: Long, annexB: ByteArray): Boolean {
        checkOpen()
        val idr = AnnexB.validateAccessUnit(annexB)
        val sequence = sequences.getOrDefault(CaptureProtocol.VIDEO, 0)
        val event = ledger.writtenEvent(sourceFrameId, captureTimeNs, encoderPtsUs, sequence, idr)
        val payload = VideoWire.compressedVideo(captureTimeNs, annexB, OPTICAL_FRAME)
        mcap.addMessage(channels.getValue(CaptureProtocol.VIDEO), captureTimeNs, captureTimeNs, payload, sequence)
        sequences[CaptureProtocol.VIDEO] = sequence + 1
        videoMessages++
        json(CaptureProtocol.FRAMES, event)
        ledger.acceptWritten(sourceFrameId, encoderPtsUs)
        return idr
    }

    /**
     * Independent raw motion from SA-53's producer, encoded with its exact [MotionEventWire] payload on the contract
     * accel/gyro channels. Every offered event is resolved once: written, or failed with every later event.
     */
    @Synchronized fun motionEvents(events: List<RawMotionEvent>, logTime: (Long) -> Long, onBytes: (Int) -> Unit = {}): Pair<MotionWriteResult, Throwable?> {
        val written = ArrayList<RawMotionEvent>(events.size)
        for ((index, event) in events.withIndex()) {
            try {
                checkOpen()
                val data = MotionEventWire.encode(recordingId, event)
                val time = logTime(event.nativeTimestampNs).coerceAtLeast(0L)
                val sequence = sequences.getOrDefault(event.kind.topic, 0)
                mcap.addMessage(channels.getValue(event.kind.topic), time, time, data, sequence)
                sequences[event.kind.topic] = sequence + 1
                motionCounts[event.kind] = motionCounts.getValue(event.kind) + 1
                written.add(event)
                onBytes(data.size + 22)
            } catch (error: Throwable) {
                return MotionWriteResult(written = written, failed = events.subList(index, events.size).toList()) to error
            }
        }
        return MotionWriteResult(written = written) to null
    }

    @Synchronized fun motionCount(kind: MotionSensorKind): Long = motionCounts.getValue(kind)

    /**
     * Writes the Inventory and the terminal Close exactly once. `completed` is downgraded to `failed` when frames are
     * unresolved, so the file never claims a completed take it cannot prove.
     */
    @Synchronized fun close(outcome: String, failureReason: String?, sensors: List<Map<String, Any?>>, calibrations: List<Map<String, Any?>>): Map<String, Any?> {
        checkOpen()
        check(!closed) { "Close already written" }
        require(outcome in setOf("completed", "failed", "aborted")) { "Unsupported outcome" }
        val unresolved = ledger.unresolvedIds().size.toLong()
        var finalOutcome = outcome
        var reason = failureReason
        if (finalOutcome == "completed" && unresolved != 0L) { finalOutcome = "failed"; reason = reason ?: "unresolved_frames" }
        if (finalOutcome == "failed" && reason == null) reason = "capture_failed"
        json(CaptureProtocol.INVENTORY, mapOf("recording_id" to recordingId, "sensors" to sensors, "calibrations" to calibrations))
        val stats = ledger.stats()
        val close = mapOf(
            "recording_id" to recordingId, "outcome" to finalOutcome,
            "failure_reason" to reason?.let(::text),
            "frames" to mapOf(
                "acquired" to stats.getValue("acquired").toString(), "submitted" to stats.getValue("submitted").toString(),
                "written" to stats.getValue("written").toString(), "dropped" to stats.getValue("dropped").toString(),
                "unresolved" to unresolved.toString()),
            "video_messages" to videoMessages.toString(),
            "drops" to dropReasons.entries.take(32).map { mapOf("reason" to it.key, "count" to it.value.toString()) },
            "motion_events" to mapOf("accel" to motionCounts.getValue(MotionSensorKind.ACCEL).toString(),
                "gyro" to motionCounts.getValue(MotionSensorKind.GYRO).toString()),
            "sensor_events" to sensorEvents.toString(),
        )
        json(CaptureProtocol.CLOSE, close)
        closed = true
        closeOutcome = finalOutcome
        return close
    }

    @Synchronized fun acquiredCount(): Long = ledger.acquired

    /** Small source-manifest declaration from the actual closed writer, never from file names alone.
     * clock_domain describes MCAP log/publish time (Unix); original native clocks remain in payloads.
     * Hashes and sizes are deliberately absent: SA-18 computes them after final metadata closes.
     */
    @Synchronized fun sourceManifestEvidence(): Map<String, Any?> {
        check(closed && closeOutcome == "completed") { "Capture is not a completed source" }
        val nativeClocks = (clocks["stream_clocks"] as Map<*, *>).values.map { it as String }
        val declarations = channels.keys.sorted().map { topic ->
            val encoding = if (topic == CaptureProtocol.VIDEO) "protobuf" else "json"
            val schema = when (topic) {
                CaptureProtocol.VIDEO -> "foxglove.CompressedVideo"
                else -> "stateaction.capture.${JSON_TOPICS.toMap().getValue(topic)}.v1"
            }
            mapOf("topic" to topic, "message_encoding" to encoding, "schema_name" to schema,
                "clock_domain" to "unix", "message_count" to sequences.getOrDefault(topic, 0).toString())
        }
        return mapOf(
            "clockDomains" to (nativeClocks + "unix").distinct().sorted(),
            "channels" to declarations,
            "counts" to mapOf("video_frames" to videoMessages.toString(), "dropped_video_frames" to ledger.dropped.toString(),
                "motion_events" to motionCounts.values.sum().toString()),
        )
    }

    @Synchronized fun stats(): Map<String, Any?> = ledger.stats() + mapOf(
        "video_messages" to videoMessages,
        "sensor_events" to sensorEvents, "drops" to dropReasons.toMap(),
        "motion_events" to motionCounts.mapKeys { it.key.id }, "closed" to closed, "close_outcome" to closeOutcome,
    )

    private fun checkOpen() = check(opened && !closed) { "Capture evidence is not open" }

    private fun json(topic: String, value: Map<String, Any?>) {
        val bytes = CaptureProtocol.json(value).toByteArray(Charsets.UTF_8)
        val now = transportNow()
        val sequence = sequences.getOrDefault(topic, 0)
        mcap.addMessage(channels.getValue(topic), now, now, bytes, sequence)
        sequences[topic] = sequence + 1
    }

    companion object {
        const val OPTICAL_FRAME = "camera_optical_frame"
        const val UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
        val JSON_TOPICS = listOf(
            CaptureProtocol.PROFILE_TOPIC to "Profile", CaptureProtocol.CLOCKS to "Clocks",
            CaptureProtocol.INVENTORY to "Inventory", CaptureProtocol.FRAMES to "FrameEvent",
            CaptureProtocol.SENSORS to "SensorEvent", CaptureProtocol.ACCEL to "MotionEvent",
            CaptureProtocol.GYRO to "MotionEvent", CaptureProtocol.CLOSE to "Close",
        )

        /** Contract `text`: 1..256 printable ASCII. */
        fun text(value: String): String {
            val printable = value.map { if (it.code in 32..126) it else '?' }.joinToString("").trim()
            return printable.ifEmpty { "capture_failed" }.take(256)
        }
    }
}
