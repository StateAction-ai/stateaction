package open.fpvlabs.stera.ar_recorder.data.h264

/** Pure builders for the strict v1.1 evidence messages, so their exact shapes are JVM-tested. */
object H264Evidence {
    const val CAMERA_CLOCK = "android.camera.sensor_timestamp"
    /** Emulator-only: host elapsed-realtime receipt time, used only when the camera clock source is not REALTIME. */
    const val SIMULATION_RECEIPT_CLOCK = "android.elapsed_realtime_receipt"
    const val MAPPING_REVISION = "android_elapsed_to_unix_v1"
    /** SensorEvent clock of SA-53's independent raw motion (`MOTION_NATIVE_CLOCK_ID`). */
    const val MOTION_CLOCK = "android.elapsed_realtime"
    /** One declared RGB calibration. Values are persisted in the recording metadata sidecar (SA-54) and `/stateaction/calibrations` (SA-182). */
    const val RGB_CALIBRATION = "rgb_arcore_image_intrinsics"

    val ABSENT_DISTORTION: Map<String, Any?> = linkedMapOf(
        "state" to "not_exposed_by_source",
        "model" to "none",
        "measured" to false,
    )

    data class Camera2CalibrationMetadata(
        val calibrationTier: String,
        val distortion: Map<String, Any?>,
    )

    /** Pure-Kotlin raster geometry snapshot so `data/h264` stays free of Android/geometry imports. */
    data class RasterGeometry(
        val sourceWidth: Int,
        val sourceHeight: Int,
        val cropLeft: Int,
        val cropTop: Int,
        val cropWidth: Int,
        val cropHeight: Int,
        val scaledWidth: Int,
        val scaledHeight: Int,
        val rotationCwDegrees: Int,
        val mirrorHorizontal: Boolean,
        val savedWidth: Int,
        val savedHeight: Int,
        val sourceToSavedMatrix: List<Double>,
    )

    /**
     * Derives truthful Camera2 calibration tier and distortion metadata from hardware characteristics.
     * Never fabricates distortion coefficients when Camera2 does not expose hardware calibration or distortion.
     */
    fun camera2CalibrationMetadata(
        intrinsicCalibration: FloatArray?,
        lensDistortion: FloatArray?,
    ): Camera2CalibrationMetadata {
        val hasHardwareIntrinsics = intrinsicCalibration != null &&
            intrinsicCalibration.size >= 4 &&
            intrinsicCalibration.all { it.isFinite() } &&
            intrinsicCalibration[0] > 0f &&
            intrinsicCalibration[1] > 0f
        val tier = if (hasHardwareIntrinsics) "camera2_intrinsic_calibration" else "camera2_focal_fallback"
        val distortion = if (
            hasHardwareIntrinsics &&
            lensDistortion != null &&
            lensDistortion.size == 5 &&
            lensDistortion.all { it.isFinite() }
        ) {
            linkedMapOf<String, Any?>(
                "state" to "reported",
                "model" to "plumb_bob",
                "coefficient_order" to "camera2_k1_k2_k3_p1_p2",
                "coefficients" to lensDistortion.map { it.toDouble() },
                "measured" to false,
            )
        } else {
            ABSENT_DISTORTION
        }
        return Camera2CalibrationMetadata(calibrationTier = tier, distortion = distortion)
    }

    /** Builds a strict `stateaction.capture.Calibration.v2` message for one saved-raster calibration revision. */
    fun calibrationV2(
        recordingId: String,
        calibrationId: String,
        raster: RasterGeometry,
        sourceIntrinsics: Map<String, Any>,
        savedIntrinsics: Map<String, Any>,
        firstSourceFrameId: Long,
        firstNativeTimestampNs: Long,
        nativeClockId: String,
        calibrationTier: String,
        intrinsicsSource: String = "arcore_image_intrinsics",
        valueType: String = "float32",
        pixelCenterConvention: String = "integer_centers",
        distortion: Map<String, Any?> = ABSENT_DISTORTION,
    ): Map<String, Any?> {
        require(firstSourceFrameId >= 0L) { "firstSourceFrameId must be non-negative" }
        require(firstNativeTimestampNs >= 0L) { "firstNativeTimestampNs must be non-negative" }
        require(calibrationTier in setOf("camera2_intrinsic_calibration", "camera2_focal_fallback")) {
            "Unsupported calibration_tier: $calibrationTier"
        }
        require(valueType in setOf("float32", "float64")) { "Unsupported value_type: $valueType" }
        require(pixelCenterConvention in setOf("camera2_active_array", "integer_centers")) {
            "Unsupported pixel_center_convention: $pixelCenterConvention"
        }
        fun num(map: Map<String, Any>, key: String): Double {
            val value = (map[key] as? Number)?.toDouble()
                ?: throw IllegalArgumentException("Calibration intrinsics missing $key")
            require(value.isFinite()) { "Non-finite calibration value for $key" }
            return value
        }
        val fx = num(savedIntrinsics, "focalLengthX")
        val fy = num(savedIntrinsics, "focalLengthY")
        val cx = num(savedIntrinsics, "principalPointX")
        val cy = num(savedIntrinsics, "principalPointY")
        require(fx > 0.0 && fy > 0.0) { "Saved focal lengths must be positive" }
        val sfx = num(sourceIntrinsics, "focalLengthX")
        val sfy = num(sourceIntrinsics, "focalLengthY")
        val scx = num(sourceIntrinsics, "principalPointX")
        val scy = num(sourceIntrinsics, "principalPointY")
        require(sfx > 0.0 && sfy > 0.0) { "Source focal lengths must be positive" }
        return linkedMapOf(
            "recording_id" to recordingId,
            "calibration_id" to calibrationId,
            "stream_id" to "rgb",
            "model" to "pinhole",
            "calibration_tier" to calibrationTier,
            "saved_width" to raster.savedWidth,
            "saved_height" to raster.savedHeight,
            "K" to listOf(fx, 0.0, cx, 0.0, fy, cy, 0.0, 0.0, 1.0),
            "P" to listOf(fx, 0.0, cx, 0.0, 0.0, fy, cy, 0.0, 0.0, 0.0, 1.0, 0.0),
            "source" to linkedMapOf(
                "width" to raster.sourceWidth,
                "height" to raster.sourceHeight,
                "intrinsics_source" to intrinsicsSource,
                "value_type" to valueType,
                "K" to listOf(sfx, 0.0, scx, 0.0, sfy, scy, 0.0, 0.0, 1.0),
            ),
            "source_to_saved" to linkedMapOf(
                "crop" to linkedMapOf(
                    "left" to raster.cropLeft,
                    "top" to raster.cropTop,
                    "width" to raster.cropWidth,
                    "height" to raster.cropHeight,
                ),
                "scaled_width" to raster.scaledWidth,
                "scaled_height" to raster.scaledHeight,
                "rotation_cw_degrees" to raster.rotationCwDegrees,
                "mirror_horizontal" to raster.mirrorHorizontal,
                "operation_order" to "crop,resize",
                "pixel_center_convention" to pixelCenterConvention,
                "matrix" to raster.sourceToSavedMatrix,
            ),
            "distortion" to distortion,
            "first_source_frame_id" to firstSourceFrameId.toString(),
            "first_native_timestamp_ns" to firstNativeTimestampNs.toString(),
            "native_clock_id" to nativeClockId,
        )
    }

    /** Fixed elapsed-realtime to Unix anchor, bracketed by two elapsed readings around one wall-clock reading. */
    class Anchor(beforeElapsedNs: Long, val epochNs: Long, afterElapsedNs: Long) {
        init { require(afterElapsedNs >= beforeElapsedNs && epochNs > 0) }
        val elapsedNs: Long = beforeElapsedNs + (afterElapsedNs - beforeElapsedNs) / 2
        /** Wall-clock millisecond resolution plus the bracket width; not a measured sensor synchronization. */
        val uncertaintyNs: Long = 1_000_000L + (afterElapsedNs - beforeElapsedNs)
        fun map(elapsedNs: Long): Long = Math.addExact(epochNs, Math.subtractExact(elapsedNs, this.elapsedNs))
    }

    fun clocks(recordingId: String, anchor: Anchor, rgbClock: String, verifiedRealtime: Boolean): Map<String, Any?> = mapOf(
        "recording_id" to recordingId,
        "recorder_transport" to mapOf(
            "clock_id" to "android.elapsed_realtime", "target_clock_id" to "unix",
            "native_anchor_ns" to anchor.elapsedNs.toString(), "epoch_anchor_ns" to anchor.epochNs.toString(),
            "method" to "fixed_host_anchor", "revision" to MAPPING_REVISION,
            "status" to if (verifiedRealtime) "same_domain" else "unverified",
            "uncertainty_ns" to anchor.uncertaintyNs.toString(), "synchronization_accuracy" to "unverified"),
        "stream_clocks" to mapOf("rgb" to rgbClock, "pose" to rgbClock, "accel" to MOTION_CLOCK, "gyro" to MOTION_CLOCK),
    )

    fun acquired(
        recordingId: String, sourceFrameId: Long, nativeNs: Long, nativeClock: String, mappedNs: Long, ptsUs: Long,
        arcoreFrameNs: Long, arcoreImageNs: Long, metadataSensorNs: Long?,
        calibrationId: String = RGB_CALIBRATION,
    ): Map<String, Any?> {
        require(nativeNs > 0 && mappedNs > 0 && ptsUs >= 0 && arcoreImageNs > 0)
        val native = linkedMapOf<String, Any?>("arcore_image_timestamp_ns" to arcoreImageNs.toString())
        if (arcoreFrameNs > 0) native["arcore_frame_timestamp_ns"] = arcoreFrameNs.toString()
        if (metadataSensorNs != null && metadataSensorNs > 0) native["metadata_sensor_timestamp_ns"] = metadataSensorNs.toString()
        return mapOf(
            "recording_id" to recordingId, "stream_id" to "rgb", "source_frame_id" to sourceFrameId.toString(), "state" to "acquired",
            "native_timestamp_ns" to nativeNs.toString(), "native_clock_id" to nativeClock,
            "mapped_capture_time_ns" to mappedNs.toString(), "clock_mapping_revision" to MAPPING_REVISION,
            "calibration_id" to calibrationId, "encoder_pts_us" to ptsUs.toString(),
            "encoder_time_base" to CaptureProtocol.TIME_BASE, "native_timestamps" to native,
        )
    }

    data class SensorPlan(
        val rgbClock: String,
        val imuRequested: Boolean,
        val accelSupported: Boolean,
        val gyroSupported: Boolean,
        val depthRequested: Boolean,
        val depthSupported: Boolean,
    )

    /** Inventory: RGB and independent raw motion with observed counts; depth is explicitly not recorded by this revision. */
    fun inventory(
        plan: SensorPlan,
        acquiredFrames: Long,
        accelEvents: Long = 0,
        gyroEvents: Long = 0,
        calibrationState: String = "unknown",
        calibrationIds: List<String> = listOf(RGB_CALIBRATION),
    ): Pair<List<Map<String, Any?>>, List<Map<String, Any?>>> {
        fun yn(value: Boolean) = if (value) "yes" else "no"
        fun absent(id: String, kind: String, requested: Boolean, supported: Boolean, reason: String) = mapOf(
            "sensor_id" to id, "kind" to kind, "requested" to yn(requested), "supported" to yn(supported),
            "enabled" to "no", "observed" to "no", "observed_count" to null, "native_clock_id" to null,
            "unavailable_reason" to when { !requested -> null; !supported -> "device_reports_unsupported"; else -> reason })
        // SA-53 always requests both raw motion sensors for a take; an unsupported sensor is explicit.
        fun motion(id: String, supported: Boolean, count: Long) = mapOf(
            "sensor_id" to id, "kind" to "imu", "requested" to "yes", "supported" to yn(supported), "enabled" to yn(supported),
            "observed" to yn(count > 0), "observed_count" to if (supported) count.toString() else null,
            "native_clock_id" to if (supported) MOTION_CLOCK else null,
            "unavailable_reason" to if (supported) null else "device_reports_unsupported")
        val sensors = listOf(
            mapOf("sensor_id" to "rgb", "kind" to "camera", "requested" to "yes", "supported" to "yes", "enabled" to "yes",
                "observed" to yn(acquiredFrames > 0), "observed_count" to acquiredFrames.toString(),
                "native_clock_id" to plan.rgbClock, "unavailable_reason" to null),
            motion("accel", plan.accelSupported, accelEvents),
            motion("gyro", plan.gyroSupported, gyroEvents),
            absent("depth", "depth", plan.depthRequested, plan.depthSupported, "depth_not_in_profile_revision"),
        )
        val ids = calibrationIds.distinct().ifEmpty { listOf(RGB_CALIBRATION) }
        val calibrations = ids.map { id ->
            mapOf("calibration_id" to id, "stream_id" to "rgb", "state" to calibrationState, "model" to "pinhole")
        }
        return sensors to calibrations
    }
}
