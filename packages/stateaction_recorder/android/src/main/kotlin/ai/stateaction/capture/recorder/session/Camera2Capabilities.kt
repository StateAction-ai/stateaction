package ai.stateaction.capture.recorder.session

import android.content.Context
import android.graphics.Rect
import android.graphics.SurfaceTexture
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics as Characteristics
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.media.MediaCodec
import android.os.Build
import android.util.Range
import android.util.Size
import ai.stateaction.capture.recorder.encoding.H264EncoderProfile
import ai.stateaction.capture.recorder.encoding.H264RgbEncoder
import kotlin.math.atan

internal class UltrawideUnavailable(val code: String, message: String) : IllegalStateException(message)

internal class Camera2Capabilities(val context: Context, val simulation: Boolean) {
    val manager = context.getSystemService(CameraManager::class.java)
    private val cameras = linkedMapOf<String, Characteristics>()
    private val failures = linkedMapOf<String, String>()
    private val sensors = context.getSystemService(SensorManager::class.java)

    init {
        manager.cameraIdList.forEach { id -> read(id) }
        if (Build.VERSION.SDK_INT >= 28) {
            cameras.values.flatMap { it.physicalCameraIds }.distinct().forEach { id -> read(id) }
        }
    }

    private fun read(id: String) {
        if (id in cameras) return
        try {
            cameras[id] = manager.getCameraCharacteristics(id)
        } catch (error: Exception) {
            failures[id] = error.javaClass.simpleName
        }
    }

    fun characteristics(id: String): Characteristics? = cameras[id]

    private val defaultRear by lazy { rearIds().firstOrNull() }

    private val defaultHorizontalFov by lazy {
        defaultRear?.let(cameras::get)?.let { camera ->
            camera.get(Characteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)
                ?.firstOrNull()?.let { focal -> horizontalFov(camera, focal) }
        }
    }

    fun routes(): List<UltrawideDiscovery.Route> {
        if (Build.VERSION.SDK_INT < 33) throw UltrawideUnavailable(
            "android_version", "Ultrawide recording requires Android 13 or newer.",
        )
        if (simulation) {
            check(H264RgbEncoder.isEmulator()) { "The simulation recorder requires an Android emulator" }
            val rear = rearIds().firstOrNull()
                ?: throw UltrawideUnavailable("camera_missing", "The simulator has no rear camera.")
            return listOf(UltrawideDiscovery.Route(rear, UltrawideDiscovery.Strategy.SIMULATION, null, null,
                emptyList(), UltrawideDiscovery.Raster(640, 480, 30)))
        }
        val encoderRasters = UltrawideDiscovery.ladder.filter { H264RgbEncoder.supportsSurface(profile(it)) }.toSet()
        val cameraList = rearIds().map { id ->
            val c = cameras.getValue(id)
            UltrawideDiscovery.Camera(
                id, lens(id, c), c.get(Characteristics.CONTROL_ZOOM_RATIO_RANGE)?.lower,
                c.physicalCameraIds.mapNotNull { physicalId -> cameras[physicalId]?.let { lens(physicalId, it) } },
                rasters(c),
            )
        }
        if (defaultHorizontalFov == null) throw UltrawideUnavailable(
            "default_rear_unverified", "This phone does not report the default rear camera's field of view.",
        )
        val result = UltrawideDiscovery.candidates(cameraList, encoderRasters)
        if (result.isEmpty()) {
            val exposed = cameraList.any {
                it.minimumZoom?.let { zoom -> zoom in 0f..<1f && zoom > 0f } == true ||
                    it.lens.isWide || it.physical.any(UltrawideDiscovery.Lens::isWide)
            }
            throw if (exposed) UltrawideUnavailable(
                "stream_or_encoder_unsupported", "This phone cannot record ultrawide at 720p or higher with a supported H.264 encoder.",
            ) else UltrawideUnavailable("ultrawide_unexposed", "This phone does not expose its ultrawide camera.")
        }
        return result
    }

    private fun rearIds() = manager.cameraIdList.filter {
        cameras[it]?.get(Characteristics.LENS_FACING) == Characteristics.LENS_FACING_BACK
    }

    fun fpsRange(route: UltrawideDiscovery.Route): Range<Int>? =
        characteristics(route.cameraId)?.get(Characteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES)
            ?.firstOrNull { it.lower == route.raster.fps && it.upper == route.raster.fps }

    private fun rasters(c: Characteristics): Set<UltrawideDiscovery.Raster> {
        val map = c.get(Characteristics.SCALER_STREAM_CONFIGURATION_MAP) ?: return emptySet()
        val video = map.getOutputSizes(MediaCodec::class.java)?.toSet().orEmpty()
        val preview = map.getOutputSizes(SurfaceTexture::class.java)?.toSet().orEmpty()
        val fps = c.get(Characteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES).orEmpty()
        return UltrawideDiscovery.ladder.filter { raster ->
            val size = Size(raster.width, raster.height)
            if (size !in video || size !in preview || fps.none { it.lower == raster.fps && it.upper == raster.fps }) {
                false
            } else {
                val duration = runCatching { map.getOutputMinFrameDuration(MediaCodec::class.java, size) }.getOrDefault(0L)
                duration == 0L || duration <= 1_000_000_000L / raster.fps + 100_000L
            }
        }.toSet()
    }

    private fun lens(id: String, c: Characteristics): UltrawideDiscovery.Lens {
        val focalLengths = c.get(Characteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.toList().orEmpty()
        return UltrawideDiscovery.Lens(id, focalLengths.minOrNull()?.let { horizontalFov(c, it) }, focalLengths)
    }

    private fun horizontalFov(c: Characteristics, focal: Float): Double? {
        val sensor = c.get(Characteristics.SENSOR_INFO_PHYSICAL_SIZE) ?: return null
        val pixels = c.get(Characteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE)?.width ?: return null
        val active = c.get(Characteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)?.width() ?: return null
        if (focal <= 0 || sensor.width <= 0 || pixels <= 0 || active <= 0) return null
        return Math.toDegrees(2 * atan(sensor.width.toDouble() * active / pixels / (2 * focal)))
    }

    fun result(route: UltrawideDiscovery.Route, source: TotalCaptureResult, callbackNs: Long): Camera2Frame {
        val logical = cameras.getValue(route.cameraId)
        val logicalArray = logical.get(Characteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)
        val physical = route.physicalId?.takeIf { route.strategy == UltrawideDiscovery.Strategy.PHYSICAL_OUTPUT }
            ?.let(source.physicalCameraTotalResults::get)
        val active = when (route.strategy) {
            UltrawideDiscovery.Strategy.PHYSICAL_OUTPUT -> physical?.cameraId
            UltrawideDiscovery.Strategy.STANDALONE -> source.get(CaptureResult.LOGICAL_MULTI_CAMERA_ACTIVE_PHYSICAL_ID) ?: route.cameraId
            else -> source.get(CaptureResult.LOGICAL_MULTI_CAMERA_ACTIVE_PHYSICAL_ID)
        }
        val activeCharacteristics = active?.let(cameras::get)
        val physicalArray = activeCharacteristics?.get(Characteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)
        val metadata = physical ?: source
        val physicalTimestamp = physical?.get(CaptureResult.SENSOR_TIMESTAMP)
        val hasOutputTimestamp = route.strategy != UltrawideDiscovery.Strategy.PHYSICAL_OUTPUT || physicalTimestamp != null
        val focal = metadata.get(CaptureResult.LENS_FOCAL_LENGTH)?.takeIf(Float::isFinite)
        val zoom = source.get(CaptureResult.CONTROL_ZOOM_RATIO)?.takeIf(Float::isFinite)
        val logicalCrop = source.get(CaptureResult.SCALER_CROP_REGION)
        val physicalCrop = physical?.get(CaptureResult.SCALER_CROP_REGION)
            ?: if (Build.VERSION.SDK_INT >= 35) source.get(CaptureResult.LOGICAL_MULTI_CAMERA_ACTIVE_PHYSICAL_SENSOR_CROP_REGION)
            else null
        val cropFraction = if (physicalCrop != null && physicalArray != null) cropWidth(physicalCrop, physicalArray)
            else if (route.strategy == UltrawideDiscovery.Strategy.PHYSICAL_OUTPUT) null
            else cropWidth(logicalCrop, logicalArray)
        val activeFov = focal?.let { focus -> activeCharacteristics?.let { horizontalFov(it, focus) } }
        val savedFov = UltrawideDiscovery.savedHorizontalFov(activeFov, cropFraction)
        val defaultFov = defaultHorizontalFov
        val framingIsWider = savedFov != null && defaultFov != null && savedFov > defaultFov
        return Camera2Frame(
            checkNotNull(source.get(CaptureResult.SENSOR_TIMESTAMP)) { "Camera2 omitted its sensor timestamp" },
            physicalTimestamp, callbackNs, route.cameraId, active, focal, zoom,
            logicalCrop, logicalArray, physicalCrop, physicalArray,
            metadata.get(CaptureResult.SENSOR_EXPOSURE_TIME), metadata.get(CaptureResult.SENSOR_ROLLING_SHUTTER_SKEW),
            metadata.get(CaptureResult.DISTORTION_CORRECTION_MODE),
            defaultRear, defaultFov, savedFov, when {
                simulation -> "simulation_only"
                hasOutputTimestamp && framingIsWider && UltrawideDiscovery.proves(route, active, focal, zoom, cropFraction, activeFov) -> "verified_ultrawide"
                else -> "unverified"
            },
        )
    }

    private fun cropWidth(crop: Rect?, active: Rect?): Double? {
        if (crop == null || active == null || crop.width() <= 0 || active.width() <= 0) return null
        return crop.width().toDouble() / active.width()
    }

    fun lenses(route: UltrawideDiscovery.Route): List<Map<String, Any?>> =
        (route.eligibleLenses.map { it.id } + listOf(route.cameraId)).distinct().mapNotNull { id ->
            val c = cameras[id] ?: return@mapNotNull null
            val distortion = finite(c.get(Characteristics.LENS_DISTORTION), 5)
            @Suppress("DEPRECATION")
            val radial = finite(c.get(Characteristics.LENS_RADIAL_DISTORTION), 6)
            mapOf(
                "physical_camera_id" to id, "active_array" to coordinates(c.get(Characteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)),
                "intrinsics" to finite(c.get(Characteristics.LENS_INTRINSIC_CALIBRATION), 5),
                "distortion_model" to when {
                    distortion != null -> "android_camera2_brown_conrady"
                    radial != null -> "android_camera2_legacy_radial"
                    else -> "unavailable"
                },
                "distortion" to distortion, "radial_distortion" to radial,
                "pose_rotation_xyzw" to finite(c.get(Characteristics.LENS_POSE_ROTATION), 4),
                "pose_translation_m" to finite(c.get(Characteristics.LENS_POSE_TRANSLATION), 3),
                "pose_reference" to c.get(Characteristics.LENS_POSE_REFERENCE),
            )
        }

    fun report(): Map<String, Any?> = mapOf(
        "schema" to "stateaction.camera2_capabilities.v1", "api_level" to Build.VERSION.SDK_INT,
        "manufacturer" to Build.MANUFACTURER, "model" to Build.MODEL, "physical_lookup_errors" to failures,
        "cameras" to cameras.map { (id, c) ->
            mapOf(
                "id" to id, "visible" to manager.cameraIdList.contains(id),
                "facing" to c.get(Characteristics.LENS_FACING), "hardware_level" to c.get(Characteristics.INFO_SUPPORTED_HARDWARE_LEVEL),
                "physical_ids" to if (Build.VERSION.SDK_INT >= 28) c.physicalCameraIds.sorted() else emptyList<String>(),
                "zoom_min" to if (Build.VERSION.SDK_INT >= 30) c.get(Characteristics.CONTROL_ZOOM_RATIO_RANGE)?.lower else null,
                "focal_mm" to lens(id, c).focalLengthsMm, "horizontal_fov_degrees" to lens(id, c).horizontalFovDegrees,
                "active_array" to coordinates(c.get(Characteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)),
                "camera_timestamp_source" to c.get(Characteristics.SENSOR_INFO_TIMESTAMP_SOURCE),
                "stream_ladder" to rasters(c).map { it.label },
            )
        },
        "encoder_ladder" to UltrawideDiscovery.ladder.filter { H264RgbEncoder.supportsSurface(profile(it)) }.map { it.label },
        "sensors" to sensors.getSensorList(android.hardware.Sensor.TYPE_ALL).map {
            mapOf("name" to it.name, "vendor" to it.vendor, "type" to it.type,
                "min_delay_us" to it.minDelay, "range" to it.maximumRange, "resolution" to it.resolution, "power_ma" to it.power)
        },
    )

    companion object {
        fun profile(raster: UltrawideDiscovery.Raster, simulation: Boolean = false): H264EncoderProfile =
            if (simulation) H264EncoderProfile.SIMULATION else H264EncoderProfile.HARDWARE.copy(
                width = raster.width, height = raster.height, fps = raster.fps,
                bitrate = if (raster.height == 1080) 12_000_000 else 8_000_000,
            )

        fun coordinates(crop: Rect?): List<Int>? = crop?.let { listOf(it.left, it.top, it.right, it.bottom) }
        private fun finite(values: FloatArray?, size: Int) = values?.takeIf { it.size == size && it.all(Float::isFinite) }?.toList()
    }
}

internal data class Camera2Frame(
    val timestampNs: Long,
    val physicalTimestampNs: Long?,
    val callbackNs: Long,
    val logicalId: String,
    val physicalId: String?,
    val focalMm: Float?,
    val zoom: Float?,
    val logicalCrop: Rect?,
    val logicalArray: Rect?,
    val physicalCrop: Rect?,
    val physicalArray: Rect?,
    val exposureNs: Long?,
    val rollingShutterSkewNs: Long?,
    val distortionMode: Int?,
    val defaultRearId: String?,
    val defaultHorizontalFov: Double?,
    val estimatedSavedHorizontalFov: Double?,
    val lensLabel: String,
) {
    fun encoderTimestampNs(physicalOutput: Boolean): Long = if (physicalOutput) {
        checkNotNull(physicalTimestampNs) { "Camera2 omitted the physical stream timestamp" }
    } else timestampNs

    fun evidence(sourceFrameId: Long, outputSequence: Int, pts: Long): Map<String, Any?> = mapOf(
        "kind" to "video_frame", "source_frame_id" to sourceFrameId.toString(), "output_sequence" to outputSequence.toString(),
        "encoder_pts_us" to pts.toString(), "camera_sensor_timestamp_ns" to timestampNs.toString(),
        "physical_sensor_timestamp_ns" to physicalTimestampNs?.toString(), "callback_elapsed_ns" to callbackNs.toString(),
        "logical_camera_id" to logicalId, "physical_camera_id" to physicalId, "focal_length_mm" to focalMm, "zoom_ratio" to zoom,
        "logical_crop" to Camera2Capabilities.coordinates(logicalCrop), "logical_active_array" to Camera2Capabilities.coordinates(logicalArray),
        "physical_crop" to Camera2Capabilities.coordinates(physicalCrop), "physical_active_array" to Camera2Capabilities.coordinates(physicalArray),
        "exposure_ns" to exposureNs?.toString(), "rolling_shutter_skew_ns" to rollingShutterSkewNs?.toString(),
        "distortion_correction_mode" to distortionMode, "lens_label" to lensLabel,
        "default_rear_camera_id" to defaultRearId,
        "default_horizontal_fov_degrees" to defaultHorizontalFov,
        "estimated_saved_horizontal_fov_degrees" to estimatedSavedHorizontalFov,
    )
}
