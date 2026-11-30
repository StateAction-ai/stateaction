package ai.stateaction.capture.recorder.session

import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.tan

/** Pure Camera2 capability and capture-result policy. IDs are opaque and local to the device. */
internal object UltrawideDiscovery {
    enum class Strategy { LOGICAL_ZOOM, PHYSICAL_OUTPUT, STANDALONE, SIMULATION }

    data class Raster(val width: Int, val height: Int, val fps: Int) {
        val label: String get() = "${width}x${height}_${fps}fps"
    }

    data class Lens(
        val id: String,
        val horizontalFovDegrees: Double?,
        val focalLengthsMm: List<Float>,
    ) {
        val isWide: Boolean get() = horizontalFovDegrees?.let { it >= MIN_HORIZONTAL_FOV_DEGREES } == true
        fun matches(focal: Float?): Boolean = focal != null && focal.isFinite() &&
            focalLengthsMm.any { abs(it - focal) <= maxOf(.05f, it * .025f) }
    }

    data class Camera(
        val id: String,
        val lens: Lens,
        val minimumZoom: Float?,
        val physical: List<Lens>,
        val rasters: Set<Raster>,
    )

    data class Route(
        val cameraId: String,
        val strategy: Strategy,
        val zoom: Float?,
        val physicalId: String?,
        val eligibleLenses: List<Lens>,
        val raster: Raster,
    )

    internal const val MIN_HORIZONTAL_FOV_DEGREES = 90.0
    const val MIN_HORIZONTAL_CROP = .9
    val ladder = listOf(Raster(1920, 1080, 30), Raster(1920, 1080, 24), Raster(1280, 720, 30))

    fun candidates(cameras: List<Camera>, availableEncoders: Set<Raster>): List<Route> {
        val zoom = cameras.filter { it.minimumZoom != null && it.minimumZoom in 0f..<1f && it.minimumZoom > 0f }
            .sortedWith(compareBy<Camera> { it.minimumZoom }.thenBy { it.id })
        val physical = cameras.flatMap { camera ->
            camera.physical.filter(Lens::isWide).map { camera to it }
        }.sortedWith(compareByDescending<Pair<Camera, Lens>> { it.second.horizontalFovDegrees }.thenBy { it.second.id })
        val standalone = cameras.filter { it.lens.isWide }
            .sortedWith(compareByDescending<Camera> { it.lens.horizontalFovDegrees }.thenBy { it.id })
        fun routes(camera: Camera, strategy: Strategy, zoomRatio: Float?, lens: Lens?, eligible: List<Lens>) =
            ladder.filter { it in camera.rasters && it in availableEncoders }.map { raster ->
                Route(camera.id, strategy, zoomRatio, lens?.id, eligible, raster)
            }
        val priorityOrder = zoom.flatMap {
            // A zoom-only HAL can still prove the lens with reported focal/FOV and sub-unity zoom.
            routes(it, Strategy.LOGICAL_ZOOM, it.minimumZoom, null, it.physical.filter(Lens::isWide))
        } + physical.flatMap { (camera, lens) ->
            routes(camera, Strategy.PHYSICAL_OUTPUT, null, lens, listOf(lens))
        } + standalone.flatMap {
            routes(it, Strategy.STANDALONE, null, it.lens, listOf(it.lens))
        }
        return priorityOrder.sortedBy { ladder.indexOf(it.raster) }
    }

    fun savedHorizontalFov(nativeFov: Double?, cropFraction: Double?): Double? {
        if (nativeFov == null || nativeFov !in 0.01..179.0) return null
        if (cropFraction == null || cropFraction !in 0.01..1.01) return null
        return Math.toDegrees(2 * atan(tan(Math.toRadians(nativeFov) / 2) * cropFraction.coerceAtMost(1.0)))
    }

    fun proves(
        route: Route,
        activeId: String?,
        focalMm: Float?,
        zoom: Float?,
        cropFraction: Double?,
        logicalWideFov: Double?,
    ): Boolean {
        if (cropFraction == null || cropFraction < MIN_HORIZONTAL_CROP || focalMm == null || focalMm <= 0f) return false
        return when (route.strategy) {
            Strategy.SIMULATION -> false
            Strategy.LOGICAL_ZOOM -> {
                val requested = checkNotNull(route.zoom)
                val floorApplied = zoom != null && abs(requested - zoom) <= maxOf(.004f, requested * .01f)
                val matching = route.eligibleLenses.firstOrNull { it.id == activeId }
                floorApplied && if (matching != null) matching.matches(focalMm)
                else activeId != null && route.eligibleLenses.isEmpty() &&
                    logicalWideFov != null && logicalWideFov >= MIN_HORIZONTAL_FOV_DEGREES
            }
            Strategy.PHYSICAL_OUTPUT, Strategy.STANDALONE ->
                activeId == route.physicalId && route.eligibleLenses.singleOrNull()?.matches(focalMm) == true
        }
    }
}
