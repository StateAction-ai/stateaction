package ai.stateaction.capture.recorder.session

import ai.stateaction.capture.recorder.session.UltrawideDiscovery.Camera
import ai.stateaction.capture.recorder.session.UltrawideDiscovery.Lens
import ai.stateaction.capture.recorder.session.UltrawideDiscovery.Raster
import ai.stateaction.capture.recorder.session.UltrawideDiscovery.Strategy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.assertThrows
import org.junit.Test

class UltrawideDiscoveryTest {
    private val high = Raster(1920, 1080, 30)
    private val high24 = Raster(1920, 1080, 24)
    private val lower = Raster(1280, 720, 30)
    private val all = setOf(high, high24, lower)
    private val wide = Lens("uw", 110.0, listOf(2.06f))
    private val regular = Lens("main", 70.0, listOf(6.8f))

    @Test fun routeOrderAndCommonOemCapabilityShapes() {
        data class Case(
            val label: String, val cameras: List<Camera>, val codecs: Set<Raster>,
            val expected: List<Pair<Strategy, Raster>>,
        )
        val cases = listOf(
            Case("logical multi-camera", listOf(Camera("rear-logical", regular, .55f, listOf(wide), all)), all,
                listOf(Strategy.LOGICAL_ZOOM to high, Strategy.PHYSICAL_OUTPUT to high,
                    Strategy.LOGICAL_ZOOM to high24, Strategy.PHYSICAL_OUTPUT to high24,
                    Strategy.LOGICAL_ZOOM to lower, Strategy.PHYSICAL_OUTPUT to lower)),
            Case("separate wide ID", listOf(Camera("uw", wide, 1f, emptyList(), all)), setOf(high24, lower),
                listOf(Strategy.STANDALONE to high24, Strategy.STANDALONE to lower)),
            Case("addressable physical output", listOf(Camera("rear", regular, 1f, listOf(wide), setOf(lower))), all,
                listOf(Strategy.PHYSICAL_OUTPUT to lower)),
            Case("legacy-level single wide sensor plus no full rate", listOf(Camera("wide-only", wide, null, emptyList(), setOf(lower))),
                all, listOf(Strategy.STANDALONE to lower)),
            Case("hidden optics exposed as zoom request only", listOf(Camera("private-hardware", regular, .48f, emptyList(), setOf(high))), all,
                listOf(Strategy.LOGICAL_ZOOM to high)),
            Case("no rear wide camera", listOf(Camera("only-rear", regular, null, emptyList(), all)), all, emptyList()),
            Case("no suitable hardware encoder", listOf(Camera("uw", wide, null, emptyList(), all)), emptySet(), emptyList()),
        )
        for (case in cases) {
            val routes = UltrawideDiscovery.candidates(case.cameras, case.codecs)
            assertEquals(case.label, case.expected, routes.map { it.strategy to it.raster })
        }
    }

    @Test fun actualLensZoomAndCropMustAgree() {
        val route = UltrawideDiscovery.candidates(
            listOf(Camera("rear", regular, .53f, listOf(wide), all)), all,
        ).first()
        assertTrue(UltrawideDiscovery.proves(route, "uw", 2.06f, .5302f, .99, null))
        assertFalse(UltrawideDiscovery.proves(route, "main", 2.06f, .5302f, .99, null))
        assertFalse(UltrawideDiscovery.proves(route, "uw", 2.06f, 1f, .99, null))
        assertFalse(UltrawideDiscovery.proves(route, "uw", 2.06f, .53f, .51, null))
        assertFalse(UltrawideDiscovery.proves(route, "uw", 2.06f, .53f, null, null))
        assertFalse(UltrawideDiscovery.proves(route, "uw", 6.8f, .53f, .99, null))
    }

    @Test fun physicalOutputUsesItsOwnSensorTimestamp() {
        val frame = Camera2Frame(
            timestampNs = 1_000L, physicalTimestampNs = 4_000L, callbackNs = 8_000L,
            logicalId = "rear", physicalId = "uw", focalMm = null, zoom = null,
            logicalCrop = null, logicalArray = null, physicalCrop = null, physicalArray = null,
            exposureNs = null, rollingShutterSkewNs = null, distortionMode = null,
            defaultRearId = null, defaultHorizontalFov = null, estimatedSavedHorizontalFov = null,
            lensLabel = "unverified",
        )
        assertEquals(1_000L, frame.encoderTimestampNs(physicalOutput = false))
        assertEquals(4_000L, frame.encoderTimestampNs(physicalOutput = true))
        assertThrows(IllegalStateException::class.java) {
            frame.copy(physicalTimestampNs = null).encoderTimestampNs(physicalOutput = true)
        }
    }

    @Test fun savedFieldOfViewUsesActualHorizontalCrop() {
        assertEquals(110.0, UltrawideDiscovery.savedHorizontalFov(110.0, 1.0)!!, 1e-9)
        assertTrue(UltrawideDiscovery.savedHorizontalFov(110.0, .98)!! > 70.0)
        assertTrue(UltrawideDiscovery.savedHorizontalFov(110.0, .45)!! < 70.0)
        assertNull(UltrawideDiscovery.savedHorizontalFov(110.0, null))
        assertNull(UltrawideDiscovery.savedHorizontalFov(null, .98))
    }

    @Test fun lowestZoomAndLargestOpticalFieldWinWithinTheirStrategies() {
        val larger = Lens("very-wide", 122.0, listOf(1.7f))
        val cameras = listOf(
            Camera("rear-a", regular, .62f, listOf(wide), setOf(high)),
            Camera("rear-b", regular, .45f, listOf(larger), setOf(lower)),
            Camera("standalone", wide, null, emptyList(), setOf(high24)),
        )
        val routes = UltrawideDiscovery.candidates(cameras, all)
        assertEquals(listOf("rear-a", "rear-a", "standalone", "rear-b", "rear-b"), routes.map { it.cameraId })
        assertEquals("very-wide", routes[4].physicalId)
    }
}
