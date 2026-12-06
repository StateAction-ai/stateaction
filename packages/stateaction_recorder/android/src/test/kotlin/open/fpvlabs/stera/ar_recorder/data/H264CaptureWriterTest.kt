package open.fpvlabs.stera.ar_recorder.data

import open.fpvlabs.stera.ar_recorder.data.h264.AnnexB
import open.fpvlabs.stera.ar_recorder.data.H264CaptureWriter
import open.fpvlabs.stera.ar_recorder.data.h264.CaptureProtocol
import open.fpvlabs.stera.ar_recorder.data.h264.H264Evidence
import open.fpvlabs.stera.ar_recorder.encoding.ContractFixtures
import open.fpvlabs.stera.ar_recorder.geometry.H264Calibration
import open.fpvlabs.stera.ar_recorder.geometry.SavedRaster
import open.fpvlabs.stera.ar_recorder.sensors.MotionSensorKind
import open.fpvlabs.stera.ar_recorder.sensors.RawMotionEvent
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Drives the production contract writer through a full take with the public golden H.264 source. When
 * STATEACTION_H264_JVM_OUT is set, the produced files are copied there for the independent Python validator
 * (scripts/validate_h264_capture.py), which re-reads them with the official mcap reader and the SA-50 checker.
 */
class H264CaptureWriterTest {
    @get:Rule val temp = TemporaryFolder()
    private val start = byteArrayOf(0, 0, 0, 1)
    private val root = ContractFixtures.captureDir.parentFile.parentFile.parentFile
    private val assets = File(root, "packages/stateaction_recorder/android/src/main/assets/stateaction/capture")
    private val recordingId = "0b6f5e1c-3d2a-4c8e-9f1a-5e2d7c4b3a19" // version 4, variant 9
    private val nals = AnnexB.nals(File(ContractFixtures.captureDir, "golden/source/baseline-5.h264").readBytes())
    private val units: List<ByteArray> = listOf(join(0, 4)) + (4 until nals.size).map { join(it, it + 1) }
    private var clock = 1_800_000_000_000_000_000L

    private fun join(from: Int, to: Int) = ByteArrayOutputStream().apply { for (n in nals.subList(from, to)) { write(start); write(n) } }.toByteArray()

    private fun writer(file: File, simulation: Boolean = false): Pair<MCAPWriter, H264CaptureWriter> {
        val mcap = MCAPWriter()
        assertTrue(mcap.open(file, profile = "", library = "test"))
        val anchor = H264Evidence.Anchor(1_000_000_000L, 1_800_000_000_000_000_000L, 1_000_000_100L)
        val profile = mutableMapOf<String, Any?>("recording_id" to recordingId,
            "rgb_profile" to if (simulation) "h264_mcap_simulation_v1" else "h264_mcap_v1",
            "qualification" to if (simulation) "simulation_only" else "unqualified",
            "encoder" to mapOf("codec" to "h264", "profile" to "main", "name" to "c2.test.avc.encoder", "hardware" to false,
                "width" to 640, "height" to 480, "fps" to 30, "bitrate" to 4_000_000, "b_frames" to 0, "idr_interval_seconds" to 1),
            "limits" to mapOf("pending_frames" to 4))
        if (simulation) profile["mapped_timeline_semantics"] = "simulation_transport_only"
        val capture = H264CaptureWriter(mcap, profile, H264Evidence.clocks(recordingId, anchor, H264Evidence.CAMERA_CLOCK, true),
            { File(assets, it).readBytes() }, { clock++ })
        capture.open()
        return mcap to capture
    }

    private val plan = H264Evidence.SensorPlan(H264Evidence.CAMERA_CLOCK, imuRequested = true, accelSupported = true,
        gyroSupported = true, depthRequested = true, depthSupported = false)

    private fun acquired(id: Long) = H264Evidence.acquired(recordingId, id, 1_000_000_000L + id * 33_333_333L,
        H264Evidence.CAMERA_CLOCK, 1_800_000_000_000_000_000L + id * 33_333_333L, id * 33_333L,
        arcoreFrameNs = 77_000L + id, arcoreImageNs = 1_000_000_000L + id * 33_333_333L, metadataSensorNs = if (id % 2 == 0L) 1_000_000_000L + id * 33_333_333L else null)

    private fun export(file: File) {
        System.getenv("STATEACTION_H264_JVM_OUT")?.let { File(it).apply { mkdirs() }.let { dir -> file.copyTo(File(dir, file.name), overwrite = true) } }
    }

    @Test fun completedTakeWritesOnlyContractChannelsAndExactCounts() {
        val file = temp.newFile("jvm_completed.mcap")
        val (mcap, capture) = writer(file)
        var unit = 0
        for (id in 0L until 6L) {
            val event = acquired(id)
            capture.frameEvent(event)
            capture.pose(event, if (id == 2L) "lost" else "tracking", if (id == 2L) null else floatArrayOf(0f, 0f, id.toFloat(), 0f, 0f, 0f, 1f))
            if (id == 3L) { capture.frameEvent(event + mapOf("state" to "dropped", "reason" to "codec_input_backpressure")); continue }
            capture.frameEvent(event + ("state" to "submitted"))
            val idr = capture.accessUnit(id, (event["mapped_capture_time_ns"] as String).toLong(), (event["encoder_pts_us"] as String).toLong(), units[unit++])
            assertEquals(id == 0L, idr)
        }
        val motion = (0L until 4L).flatMap { i ->
            listOf(RawMotionEvent(MotionSensorKind.ACCEL, i, 1_000_000_000L + i * 10_000_000L, 1_000_000_050L + i * 10_000_000L, 3, 0f, 9.81f, 0.1f),
                RawMotionEvent(MotionSensorKind.GYRO, i, 1_000_000_001L + i * 10_000_000L, 1_000_000_060L + i * 10_000_000L, null, 0.01f, -0.02f, 0f))
        }
        val (result, error) = capture.motionEvents(motion, { it + 1_799_999_999_000_000_000L })
        assertNull(error)
        assertEquals(8, result.written.size)
        val (sensors, calibrations) = H264Evidence.inventory(plan, capture.acquiredCount(),
            capture.motionCount(MotionSensorKind.ACCEL), capture.motionCount(MotionSensorKind.GYRO))
        val close = capture.close("completed", null, sensors, calibrations)
        mcap.finish()
        assertEquals("completed", close["outcome"])
        assertEquals(mapOf("accel" to "4", "gyro" to "4"), close["motion_events"])
        // After Close no event can be written; it is resolved as failed, never dropped silently.
        val (late, lateError) = capture.motionEvents(motion.take(1), { it })
        assertEquals(1, late.failed.size); assertNotNull(lateError)
        assertEquals(mapOf("acquired" to "6", "submitted" to "5", "written" to "5", "dropped" to "1", "unresolved" to "0"), close["frames"])
        assertEquals("5", close["video_messages"])
        assertEquals("6", close["sensor_events"])
        assertEquals(listOf(mapOf("reason" to "codec_input_backpressure", "count" to "1")), close["drops"])
        assertEquals(5L, capture.stats()["pose_messages"])
        assertEquals(1L, capture.stats()["invalid_pose_events"])
        val declaration = capture.sourceManifestEvidence()
        assertEquals(mapOf("video_frames" to "5", "dropped_video_frames" to "1", "motion_events" to "8"), declaration["counts"])
        val declaredChannels = declaration["channels"] as List<Map<String, Any?>>
        assertEquals("5", declaredChannels.single { it["topic"] == "/camera/rgb/video" }["message_count"])
        assertEquals("1", declaredChannels.single { it["topic"] == "/stateaction/close" }["message_count"])
        assertTrue(declaredChannels.none { it["topic"] == CaptureProtocol.CALIBRATIONS })
        assertEquals(45L, declaredChannels.sumOf { (it["message_count"] as String).toLong() })
        assertTrue(declaredChannels.all { it["clock_domain"] == "unix" })
        assertTrue((declaration["clockDomains"] as List<*>).contains(H264Evidence.CAMERA_CLOCK))
        export(file)
    }

    @Test fun unresolvedFramesNeverCloseAsCompleted() {
        val file = temp.newFile("jvm_unresolved.mcap")
        val (mcap, capture) = writer(file, simulation = true)
        val first = acquired(0)
        capture.frameEvent(first); capture.frameEvent(first + ("state" to "submitted"))
        capture.accessUnit(0, (first["mapped_capture_time_ns"] as String).toLong(), 0, units[0])
        val second = acquired(1)
        capture.frameEvent(second); capture.frameEvent(second + ("state" to "submitted"))
        val (sensors, calibrations) = H264Evidence.inventory(plan, capture.acquiredCount())
        val close = capture.close("completed", null, sensors, calibrations)
        mcap.finish()
        assertEquals("failed", close["outcome"])
        assertThrows(IllegalStateException::class.java) { capture.sourceManifestEvidence() }
        assertEquals("unresolved_frames", close["failure_reason"])
        assertEquals("1", (close["frames"] as Map<*, *>)["unresolved"])
        export(file)
    }

    @Test fun identityAndOrderingViolationsAreRejected() {
        val (mcap, capture) = writer(temp.newFile("jvm_rejects.mcap"))
        val first = acquired(0)
        capture.frameEvent(first)
        // A predicted frame cannot start the video; an unknown source frame or changed PTS cannot be written.
        assertThrows(IllegalArgumentException::class.java) { capture.accessUnit(0, (first["mapped_capture_time_ns"] as String).toLong(), 0, units[1]) }
        assertThrows(IllegalStateException::class.java) { capture.accessUnit(9, 1, 0, units[0]) }
        assertThrows(IllegalArgumentException::class.java) { capture.accessUnit(0, (first["mapped_capture_time_ns"] as String).toLong(), 7, units[0]) }
        assertThrows(IllegalArgumentException::class.java) { capture.frameEvent(first) }
        assertThrows(IllegalArgumentException::class.java) { capture.frameEvent(first + ("encoder_pts_us" to "5") + ("state" to "submitted")) }
        assertThrows(IllegalArgumentException::class.java) { capture.pose(first, "tracking", floatArrayOf(Float.NaN, 0f, 0f, 0f, 0f, 0f, 1f)) }
        mcap.finish()
    }

    @Test fun profileAndIdentityPreconditionsFailClosed() {
        val mcap = MCAPWriter()
        assertTrue(mcap.open(temp.newFile("jvm_bad.mcap"), profile = "", library = "test"))
        val anchor = H264Evidence.Anchor(1, 1_800_000_000_000_000_000L, 2)
        assertThrows(IllegalArgumentException::class.java) {
            H264CaptureWriter(mcap, mapOf("recording_id" to "session_20261101"), H264Evidence.clocks("session_20261101", anchor, H264Evidence.CAMERA_CLOCK, true), { ByteArray(0) }, { 1 })
        }
        assertThrows(IllegalArgumentException::class.java) {
            H264CaptureWriter(mcap, mapOf("recording_id" to recordingId, "rgb_profile" to "h264_mcap_simulation_v1", "qualification" to "unqualified"),
                H264Evidence.clocks(recordingId, anchor, H264Evidence.CAMERA_CLOCK, true), { ByteArray(0) }, { 1 })
        }
        mcap.finish()
    }

    @Test fun calibrationsChannelEmitsStrictCalibrationV2AndUpdatesManifestEvidence() {
        val file = temp.newFile("jvm_calibrations.mcap")
        val (mcap, capture) = writer(file)
        val cal = H264Calibration(640, 480)
        val hwMeta = H264Evidence.camera2CalibrationMetadata(
            intrinsicCalibration = floatArrayOf(520.0f, 519.5f, 320.25f, 240.5f, 0.0f),
            lensDistortion = floatArrayOf(-0.08f, 0.02f, -0.003f, 0.001f, -0.0005f),
        )
        val fallbackMeta = H264Evidence.camera2CalibrationMetadata(
            intrinsicCalibration = null,
            lensDistortion = floatArrayOf(-0.08f, 0.02f, -0.003f, 0.001f, -0.0005f),
        )
        assertEquals("camera2_intrinsic_calibration", hwMeta.calibrationTier)
        assertEquals("reported", hwMeta.distortion["state"])
        assertEquals("camera2_focal_fallback", fallbackMeta.calibrationTier)
        assertEquals("not_exposed_by_source", fallbackMeta.distortion["state"])

        val intr0 = mapOf<String, Any>(
            "focalLengthX" to 520.0f, "focalLengthY" to 519.5f,
            "principalPointX" to 320.25f, "principalPointY" to 240.5f,
            "imageWidth" to 640, "imageHeight" to 480,
        )
        val intr1 = mapOf<String, Any>(
            "focalLengthX" to 525.0f, "focalLengthY" to 524.5f,
            "principalPointX" to 319.75f, "principalPointY" to 241.0f,
            "imageWidth" to 640, "imageHeight" to 480,
        )

        for (id in 0L until 3L) {
            val prevCount = cal.revisionCount
            val intr = if (id < 2L) intr0 else intr1
            assertNull(cal.observe(id, 640, 480, intr))
            val nativeNs = 1_000_000_000L + id * 33_333_333L
            val mappedNs = 1_800_000_000_000_000_000L + id * 33_333_333L
            if (cal.revisionCount > prevCount) {
                val rev = cal.latestRevision!!
                val meta = if (rev.revisionIndex == 0) hwMeta else fallbackMeta
                val calMsg = H264Evidence.calibrationV2(
                    recordingId = recordingId,
                    calibrationId = rev.calibrationId,
                    raster = H264Evidence.RasterGeometry(
                        sourceWidth = rev.raster.sourceWidth,
                        sourceHeight = rev.raster.sourceHeight,
                        cropLeft = rev.raster.cropLeft,
                        cropTop = rev.raster.cropTop,
                        cropWidth = rev.raster.cropWidth,
                        cropHeight = rev.raster.cropHeight,
                        scaledWidth = rev.raster.scaledWidth,
                        scaledHeight = rev.raster.scaledHeight,
                        rotationCwDegrees = rev.raster.rotationCwDegrees,
                        mirrorHorizontal = rev.raster.mirrorHorizontal,
                        savedWidth = rev.raster.savedWidth,
                        savedHeight = rev.raster.savedHeight,
                        sourceToSavedMatrix = rev.raster.sourceToSaved().toList(),
                    ),
                    sourceIntrinsics = rev.sourceIntrinsics,
                    savedIntrinsics = rev.intrinsics,
                    firstSourceFrameId = rev.firstFrameIndex,
                    firstNativeTimestampNs = nativeNs,
                    nativeClockId = H264Evidence.CAMERA_CLOCK,
                    calibrationTier = meta.calibrationTier,
                    distortion = meta.distortion,
                )
                capture.calibration(calMsg)
            }
            val event = H264Evidence.acquired(
                recordingId, id, nativeNs, H264Evidence.CAMERA_CLOCK, mappedNs, id * 33_333L,
                arcoreFrameNs = 77_000L + id, arcoreImageNs = nativeNs, metadataSensorNs = nativeNs,
                calibrationId = cal.currentCalibrationId,
            )
            capture.frameEvent(event)
            capture.frameEvent(event + ("state" to "submitted"))
            capture.accessUnit(id, mappedNs, id * 33_333L, units[id.toInt()])
        }

        val (sensors, calibrations) = H264Evidence.inventory(
            plan, capture.acquiredCount(), calibrationState = cal.inventoryState, calibrationIds = cal.calibrationIds(),
        )
        val close = capture.close("completed", null, sensors, calibrations)
        mcap.finish()

        assertEquals("completed", close["outcome"])
        assertEquals(2L, capture.stats()["calibration_messages"])
        val declaration = capture.sourceManifestEvidence()
        @Suppress("UNCHECKED_CAST")
        val declaredChannels = declaration["channels"] as List<Map<String, Any?>>
        val calChannel = declaredChannels.single { it["topic"] == CaptureProtocol.CALIBRATIONS }
        assertEquals("json", calChannel["message_encoding"])
        assertEquals(CaptureProtocol.CALIBRATION_SCHEMA, calChannel["schema_name"])
        assertEquals("unix", calChannel["clock_domain"])
        assertEquals("2", calChannel["message_count"])

        // Read back the actual MCAP records and validate schema bytes, channel metadata, message order and Calibration.v2 schema conformance.
        val parsed = readMcapRecords(file.readBytes())
        val schemaBytes = File(ContractFixtures.captureDir, "Calibration.v2.schema.json").readBytes()
        val calSchema = parsed.schemas.values.single { it.name == CaptureProtocol.CALIBRATION_SCHEMA }
        assertEquals("jsonschema", calSchema.encoding)
        assertArrayEquals(schemaBytes, calSchema.data)

        val calChannelDef = parsed.channels.values.single { it.topic == CaptureProtocol.CALIBRATIONS }
        assertEquals("json", calChannelDef.encoding)
        assertEquals(calSchema.id, calChannelDef.schemaId)

        val calMessages = parsed.messages.filter { parsed.channels.getValue(it.channelId).topic == CaptureProtocol.CALIBRATIONS }
        assertEquals(2, calMessages.size)
        assertEquals(listOf(0, 1), calMessages.map { it.sequence })

        // Verify each calibration message precedes the first FrameEvent referencing its calibration_id.
        val schemaJson = JSONObject(String(schemaBytes, Charsets.UTF_8))
        val firstFrameIndexByCal = mutableMapOf<String, Int>()
        val calIndexByCal = mutableMapOf<String, Int>()
        parsed.messages.forEachIndexed { idx, msg ->
            val topic = parsed.channels.getValue(msg.channelId).topic
            if (topic == CaptureProtocol.CALIBRATIONS) {
                val obj = JSONObject(String(msg.data, Charsets.UTF_8))
                assertValidCalibrationV2(obj, schemaJson)
                calIndexByCal[obj.getString("calibration_id")] = idx
            } else if (topic == CaptureProtocol.FRAMES) {
                val obj = JSONObject(String(msg.data, Charsets.UTF_8))
                firstFrameIndexByCal.putIfAbsent(obj.getString("calibration_id"), idx)
            }
        }
        assertEquals(setOf(H264Evidence.RGB_CALIBRATION, "${H264Evidence.RGB_CALIBRATION}_r1"), calIndexByCal.keys)
        for ((cid, calIdx) in calIndexByCal) {
            assertTrue("Calibration $cid must precede its first FrameEvent", calIdx < firstFrameIndexByCal.getValue(cid))
        }

        // Verify /stateaction/inventory declares both calibration IDs.
        val inventoryMsg = parsed.messages.single { parsed.channels.getValue(it.channelId).topic == CaptureProtocol.INVENTORY }
        val inventoryJson = JSONObject(String(inventoryMsg.data, Charsets.UTF_8))
        val invCalIds = (0 until inventoryJson.getJSONArray("calibrations").length())
            .map { inventoryJson.getJSONArray("calibrations").getJSONObject(it).getString("calibration_id") }
            .toSet()
        assertEquals(setOf(H264Evidence.RGB_CALIBRATION, "${H264Evidence.RGB_CALIBRATION}_r1"), invCalIds)

        val firstCal = JSONObject(String(calMessages[0].data, Charsets.UTF_8))
        assertEquals("camera2_intrinsic_calibration", firstCal.getString("calibration_tier"))
        assertEquals("0", firstCal.getString("first_source_frame_id"))
        assertEquals("reported", firstCal.getJSONObject("distortion").getString("state"))
        assertEquals("camera2_k1_k2_k3_p1_p2", firstCal.getJSONObject("distortion").getString("coefficient_order"))

        val secondCal = JSONObject(String(calMessages[1].data, Charsets.UTF_8))
        assertEquals("camera2_focal_fallback", secondCal.getString("calibration_tier"))
        assertEquals("2", secondCal.getString("first_source_frame_id"))
        assertEquals("not_exposed_by_source", secondCal.getJSONObject("distortion").getString("state"))
        assertEquals("none", secondCal.getJSONObject("distortion").getString("model"))
        assertFalse(secondCal.getJSONObject("distortion").getBoolean("measured"))
    }

    @Test fun calibrationValidationFailsClosedOnInvalidOrDuplicateEvents() {
        val (mcap, capture) = writer(temp.newFile("jvm_bad_cal.mcap"))
        val raster = SavedRaster.identity(640, 480)
        val intr = mapOf<String, Any>(
            "focalLengthX" to 520.0, "focalLengthY" to 519.5,
            "principalPointX" to 320.0, "principalPointY" to 240.0,
            "imageWidth" to 640, "imageHeight" to 480,
        )
        val valid = H264Evidence.calibrationV2(
            recordingId = recordingId,
            calibrationId = H264Evidence.RGB_CALIBRATION,
            raster = H264Evidence.RasterGeometry(
                sourceWidth = raster.sourceWidth,
                sourceHeight = raster.sourceHeight,
                cropLeft = raster.cropLeft,
                cropTop = raster.cropTop,
                cropWidth = raster.cropWidth,
                cropHeight = raster.cropHeight,
                scaledWidth = raster.scaledWidth,
                scaledHeight = raster.scaledHeight,
                rotationCwDegrees = raster.rotationCwDegrees,
                mirrorHorizontal = raster.mirrorHorizontal,
                savedWidth = raster.savedWidth,
                savedHeight = raster.savedHeight,
                sourceToSavedMatrix = raster.sourceToSaved().toList(),
            ),
            sourceIntrinsics = intr,
            savedIntrinsics = intr,
            firstSourceFrameId = 0L,
            firstNativeTimestampNs = 1_000_000_000L,
            nativeClockId = H264Evidence.CAMERA_CLOCK,
            calibrationTier = "camera2_intrinsic_calibration",
        )
        capture.calibration(valid)
        // Duplicate calibration_id rejected.
        assertThrows(IllegalArgumentException::class.java) { capture.calibration(valid) }
        // Wrong recording_id rejected.
        assertThrows(IllegalArgumentException::class.java) {
            capture.calibration(valid + mapOf("calibration_id" to "cal_other", "recording_id" to "00000000-0000-4000-8000-000000000000"))
        }
        // Invalid calibration_tier rejected.
        assertThrows(IllegalArgumentException::class.java) {
            capture.calibration(valid + mapOf("calibration_id" to "cal_bad_tier", "calibration_tier" to "arcore_legacy"))
        }
        // Non-positive focal length rejected.
        assertThrows(IllegalArgumentException::class.java) {
            capture.calibration(valid + mapOf("calibration_id" to "cal_bad_k", "K" to listOf(0.0, 0.0, 320.0, 0.0, 520.0, 240.0, 0.0, 0.0, 1.0)))
        }
        // Invalid distortion rejected.
        assertThrows(IllegalArgumentException::class.java) {
            capture.calibration(valid + mapOf("calibration_id" to "cal_bad_dist", "distortion" to mapOf("state" to "not_exposed_by_source", "model" to "none", "measured" to true)))
        }
        // Unexpected extra key rejected (additionalProperties: false).
        assertThrows(IllegalArgumentException::class.java) {
            capture.calibration(valid + mapOf("calibration_id" to "cal_extra", "unexpected" to 1))
        }
        // Saved dimensions mismatching encoder profile rejected.
        assertThrows(IllegalArgumentException::class.java) {
            capture.calibration(valid + mapOf("calibration_id" to "cal_wrong_dim", "saved_width" to 1280))
        }
        // Calibration emitted after a FrameEvent already referenced its calibration_id is rejected.
        val lateCalId = "cal_late"
        val frameRefLate = H264Evidence.acquired(
            recordingId, 0L, 1_000_000_000L, H264Evidence.CAMERA_CLOCK, 1_800_000_000_000_000_000L, 0L,
            arcoreFrameNs = 77_000L, arcoreImageNs = 1_000_000_000L, metadataSensorNs = 1_000_000_000L,
            calibrationId = lateCalId,
        )
        capture.frameEvent(frameRefLate)
        assertThrows(IllegalArgumentException::class.java) {
            capture.calibration(valid + mapOf("calibration_id" to lateCalId))
        }
        // Zeroed LENS_INTRINSIC_CALIBRATION never claims hardware calibration or distortion.
        val zeroed = H264Evidence.camera2CalibrationMetadata(floatArrayOf(0f, 0f, 0f, 0f, 0f), floatArrayOf(0.1f, 0.2f, 0.3f, 0.4f, 0.5f))
        assertEquals("camera2_focal_fallback", zeroed.calibrationTier)
        assertEquals("not_exposed_by_source", zeroed.distortion["state"])
        mcap.finish()
    }

    private data class ParsedSchema(val id: Int, val name: String, val encoding: String, val data: ByteArray)
    private data class ParsedChannel(val id: Int, val schemaId: Int, val topic: String, val encoding: String)
    private data class ParsedMessage(val channelId: Int, val sequence: Int, val data: ByteArray)
    private data class ParsedMcap(val schemas: Map<Int, ParsedSchema>, val channels: Map<Int, ParsedChannel>, val messages: List<ParsedMessage>)

    private fun readMcapRecords(bytes: ByteArray): ParsedMcap {
        val schemas = mutableMapOf<Int, ParsedSchema>()
        val channels = mutableMapOf<Int, ParsedChannel>()
        val messages = mutableListOf<ParsedMessage>()
        fun readStr(buf: ByteBuffer): String {
            val len = buf.int
            val out = ByteArray(len)
            buf.get(out)
            return String(out, Charsets.UTF_8)
        }
        fun parseStream(slice: ByteArray, start: Int, end: Int) {
            var pos = start
            while (pos < end) {
                val op = slice[pos].toInt() and 0xFF
                val len = ByteBuffer.wrap(slice, pos + 1, 8).order(ByteOrder.LITTLE_ENDIAN).long.toInt()
                val bodyStart = pos + 9
                val body = ByteBuffer.wrap(slice, bodyStart, len).order(ByteOrder.LITTLE_ENDIAN)
                when (op) {
                    0x03 -> { // Schema
                        val id = body.short.toInt() and 0xFFFF
                        val name = readStr(body)
                        val encoding = readStr(body)
                        val dataLen = body.int
                        val data = ByteArray(dataLen)
                        body.get(data)
                        schemas[id] = ParsedSchema(id, name, encoding, data)
                    }
                    0x04 -> { // Channel
                        val id = body.short.toInt() and 0xFFFF
                        val schemaId = body.short.toInt() and 0xFFFF
                        val topic = readStr(body)
                        val encoding = readStr(body)
                        channels[id] = ParsedChannel(id, schemaId, topic, encoding)
                    }
                    0x05 -> { // Message
                        val channelId = body.short.toInt() and 0xFFFF
                        val sequence = body.int
                        body.long // log_time
                        body.long // publish_time
                        val data = ByteArray(body.remaining())
                        body.get(data)
                        messages.add(ParsedMessage(channelId, sequence, data))
                    }
                    0x06 -> { // Chunk (uncompressed)
                        body.long; body.long; body.long; body.int
                        val compression = readStr(body)
                        assertEquals("", compression)
                        val recordsLen = body.long.toInt()
                        val innerStart = body.position()
                        parseStream(slice, innerStart, innerStart + recordsLen)
                    }
                    0x0F -> return // DataEnd
                }
                pos = bodyStart + len
            }
        }
        parseStream(bytes, 8, bytes.size - 8)
        return ParsedMcap(schemas, channels, messages)
    }

    private fun assertValidCalibrationV2(obj: JSONObject, schema: JSONObject) {
        val defs = schema.getJSONObject("\$defs")
        val props = schema.getJSONObject("properties")
        val required = schema.getJSONArray("required").let { arr -> (0 until arr.length()).map { arr.getString(it) }.toSet() }
        val allowed = props.keys().asSequence().toSet()
        val actual = obj.keys().asSequence().toSet()
        assertEquals("Calibration.v2 required/allowed keys must match exactly", required, actual)
        assertTrue(actual.all { it in allowed })

        val uuidPattern = Regex(defs.getJSONObject("uuid").getString("pattern"))
        val labelPattern = Regex(defs.getJSONObject("label").getString("pattern"))
        val int64Pattern = Regex(defs.getJSONObject("int64Decimal").getString("pattern"))
        val clockPattern = Regex(defs.getJSONObject("clockDomain").getString("pattern"))

        assertTrue(uuidPattern.matches(obj.getString("recording_id")))
        assertTrue(labelPattern.matches(obj.getString("calibration_id")))
        assertEquals("rgb", obj.getString("stream_id"))
        assertEquals("pinhole", obj.getString("model"))
        assertTrue(obj.getString("calibration_tier") in setOf("camera2_intrinsic_calibration", "camera2_focal_fallback"))
        assertTrue(obj.getInt("saved_width") in 1..16384)
        assertTrue(obj.getInt("saved_height") in 1..16384)
        val kArr = obj.getJSONArray("K")
        assertEquals(9, kArr.length())
        assertTrue(kArr.getDouble(0) > 0.0 && kArr.getDouble(0).isFinite())
        assertTrue(kArr.getDouble(4) > 0.0 && kArr.getDouble(4).isFinite())
        assertEquals(0.0, kArr.getDouble(1), 0.0)
        assertEquals(0.0, kArr.getDouble(3), 0.0)
        assertEquals(0.0, kArr.getDouble(6), 0.0)
        assertEquals(0.0, kArr.getDouble(7), 0.0)
        assertEquals(1.0, kArr.getDouble(8), 0.0)
        val pArr = obj.getJSONArray("P")
        assertEquals(12, pArr.length())
        for (i in 0 until 12) assertTrue(pArr.getDouble(i).isFinite())

        val source = obj.getJSONObject("source")
        assertEquals(setOf("width", "height", "intrinsics_source", "value_type", "K"), source.keys().asSequence().toSet())
        assertTrue(source.getInt("width") in 1..16384)
        assertTrue(source.getInt("height") in 1..16384)
        assertTrue(labelPattern.matches(source.getString("intrinsics_source")))
        assertTrue(source.getString("value_type") in setOf("float32", "float64"))
        val skArr = source.getJSONArray("K")
        assertEquals(9, skArr.length())
        assertTrue(skArr.getDouble(0) > 0.0 && skArr.getDouble(0).isFinite())
        assertTrue(skArr.getDouble(4) > 0.0 && skArr.getDouble(4).isFinite())

        val s2s = obj.getJSONObject("source_to_saved")
        assertEquals(
            setOf("crop", "scaled_width", "scaled_height", "rotation_cw_degrees", "mirror_horizontal", "operation_order", "pixel_center_convention", "matrix"),
            s2s.keys().asSequence().toSet(),
        )
        val crop = s2s.getJSONObject("crop")
        assertEquals(setOf("left", "top", "width", "height"), crop.keys().asSequence().toSet())
        assertTrue(crop.getInt("left") in 0..16383)
        assertTrue(crop.getInt("top") in 0..16383)
        assertTrue(crop.getInt("width") in 1..16384)
        assertTrue(crop.getInt("height") in 1..16384)
        assertTrue(s2s.getInt("scaled_width") in 1..16384)
        assertTrue(s2s.getInt("scaled_height") in 1..16384)
        assertTrue(s2s.getInt("rotation_cw_degrees") in setOf(0, 90, 180, 270))
        assertTrue(s2s.get("mirror_horizontal") is Boolean)
        assertEquals("crop,resize", s2s.getString("operation_order"))
        assertTrue(s2s.getString("pixel_center_convention") in setOf("camera2_active_array", "integer_centers"))
        val matArr = s2s.getJSONArray("matrix")
        assertEquals(9, matArr.length())
        for (i in 0 until 9) assertTrue(matArr.getDouble(i).isFinite())

        val dist = obj.getJSONObject("distortion")
        when (dist.getString("state")) {
            "reported" -> {
                assertEquals(setOf("state", "model", "coefficient_order", "coefficients", "measured"), dist.keys().asSequence().toSet())
                assertEquals("plumb_bob", dist.getString("model"))
                assertTrue(dist.getString("coefficient_order") in setOf("opencv_k1_k2_p1_p2_k3", "camera2_k1_k2_k3_p1_p2"))
                assertEquals(5, dist.getJSONArray("coefficients").length())
            }
            "not_exposed_by_source" -> {
                assertEquals(setOf("state", "model", "measured"), dist.keys().asSequence().toSet())
                assertEquals("none", dist.getString("model"))
                assertFalse(dist.getBoolean("measured"))
            }
            else -> fail("Unexpected distortion state: ${dist.getString("state")}")
        }
        assertTrue(int64Pattern.matches(obj.getString("first_source_frame_id")))
        assertTrue(int64Pattern.matches(obj.getString("first_native_timestamp_ns")))
        assertTrue(clockPattern.matches(obj.getString("native_clock_id")))
    }
}
