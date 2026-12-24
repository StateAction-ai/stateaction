package ai.stateaction.capture.recorder.geometry

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RecordingOrientationTest {
    @Test fun gravityMapsToAllFourDeviceOrientations() {
        assertEquals(0, RecordingOrientation.deviceRotationCcwFromGravity(0f, 9.81f, 0f))
        assertEquals(90, RecordingOrientation.deviceRotationCcwFromGravity(9.81f, 0f, 0f))
        assertEquals(180, RecordingOrientation.deviceRotationCcwFromGravity(0f, -9.81f, 0f))
        assertEquals(270, RecordingOrientation.deviceRotationCcwFromGravity(-9.81f, 0f, 0f))
    }

    @Test fun flatOrInvalidGravityReturnsNull() {
        assertNull(RecordingOrientation.deviceRotationCcwFromGravity(0f, 0f, 9.81f))
        assertNull(RecordingOrientation.deviceRotationCcwFromGravity(0.5f, -0.5f, 9.75f))
        assertNull(RecordingOrientation.deviceRotationCcwFromGravity(Float.NaN, 9.8f, 0f))
        assertNull(RecordingOrientation.deviceRotationCcwFromGravity(0f, Float.POSITIVE_INFINITY, 0f))
    }

    @Test fun rearCamera90SensorProducesUprightRotationInAllFourDeviceOrientations() {
        // Standard Pixel rear camera: sensorOrientation = 90.
        // Portrait upright -> rotate 90 CW (1080x1920)
        assertEquals(90, RecordingOrientation.uprightRotationCwDegrees(90, true, floatArrayOf(0f, 9.8f, 0f)))
        // Landscape-left (top speaker on left, USB on right) -> already upright, 0 CW (1920x1080)
        assertEquals(0, RecordingOrientation.uprightRotationCwDegrees(90, true, floatArrayOf(9.8f, 0f, 0f)))
        // Portrait upside-down -> rotate 270 CW (1080x1920)
        assertEquals(270, RecordingOrientation.uprightRotationCwDegrees(90, true, floatArrayOf(0f, -9.8f, 0f)))
        // Landscape-right (top speaker on right, USB on left — previously upside-down!) -> rotate 180 CW (1920x1080)
        assertEquals(180, RecordingOrientation.uprightRotationCwDegrees(90, true, floatArrayOf(-9.8f, 0f, 0f)))
    }

    @Test fun frontCamera270SensorProducesUprightRotation() {
        assertEquals(270, RecordingOrientation.uprightRotationCwDegrees(270, false, floatArrayOf(0f, 9.8f, 0f)))
        assertEquals(0, RecordingOrientation.uprightRotationCwDegrees(270, false, floatArrayOf(9.8f, 0f, 0f)))
        assertEquals(90, RecordingOrientation.uprightRotationCwDegrees(270, false, floatArrayOf(0f, -9.8f, 0f)))
        assertEquals(180, RecordingOrientation.uprightRotationCwDegrees(270, false, floatArrayOf(-9.8f, 0f, 0f)))
    }

    @Test fun flatOrUnavailableGravityFallsBackToDisplayRotation() {
        assertEquals(90, RecordingOrientation.uprightRotationCwDegrees(90, true, null, displayRotationDegreesCcw = 0))
        assertEquals(0, RecordingOrientation.uprightRotationCwDegrees(90, true, floatArrayOf(0f, 0f, 9.8f), displayRotationDegreesCcw = 90))
        assertEquals(180, RecordingOrientation.uprightRotationCwDegrees(90, true, null, displayRotationDegreesCcw = 270))
        assertEquals(0, RecordingOrientation.uprightRotationCwDegrees(0, true, null, displayRotationDegreesCcw = 0))
    }
}
