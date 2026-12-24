package ai.stateaction.capture.recorder.session

import ai.stateaction.capture.recorder.session.MountCheckPolicy.Quality
import ai.stateaction.capture.recorder.session.MountCheckPolicy.Vector
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.cos
import kotlin.math.sin

class MountCheckPolicyTest {
    @Test fun cameraOrientationUsesFixedSensorAxes() {
        val expected = Vector(0.0, -8.0, -6.0)
        val naturalVectors = listOf(
            0 to Vector(0.0, 8.0, 6.0),
            90 to Vector(8.0, 0.0, 6.0),
            180 to Vector(0.0, -8.0, 6.0),
            270 to Vector(-8.0, 0.0, 6.0),
        )
        naturalVectors.forEach { (orientation, natural) ->
            val camera = MountCheckPolicy.cameraVector(natural, orientation)
            assertEquals(expected.x, camera.x, 1e-12)
            assertEquals(expected.y, camera.y, 1e-12)
            assertEquals(expected.z, camera.z, 1e-12)
            assertEquals(36.869897, MountCheckPolicy.angles(camera).pitch, 1e-6)
            assertEquals(0.0, MountCheckPolicy.angles(camera).levelRoll!!, 1e-12)
        }
        assertEquals(0.0, MountCheckPolicy.angles(Vector(0.0, 8.0, -6.0)).levelRoll!!, 1e-12)
        assertNull(MountCheckPolicy.angles(Vector(0.0, -1.0, -9.8)).roll)
    }

    @Test fun stationarityRequiresFullGravityAndGyroWindow() {
        val angle = Math.toRadians(38.0)
        val gravity = Vector(9.81 * cos(angle), 0.0, 9.81 * sin(angle))
        val window = MountCheckPolicy.MotionWindow()
        val start = 10_000_000_000L
        for (i in 0..99) {
            val now = start + i * 10_000_000L
            window.addGravity(now, gravity)
            window.addGyro(now, .01)
        }
        val now = start + 990_000_000
        val stable = window.read(now, 90)
        assertTrue(stable.stationary)
        assertEquals(38.0, stable.pitch!!, 1e-8)
        assertEquals(100.0, stable.rate!!, 1e-8)
        window.addGyro(now + 10_000_000, .1)
        assertFalse(window.read(now + 10_000_000, 90).stationary)
        assertFalse(window.read(now + 2_000_000_000L, 90).stationary)
    }

    @Test fun hintsPrioritizeMotionThenRollPitchBalanceAndHands() {
        data class Case(val stable: Boolean, val roll: Double?, val pitch: Double?,
                        val balance: Double?, val hands: Double, val held: Boolean,
                        val quality: Quality, val message: String)
        val cases = listOf(
            Case(false, 14.0, 9.0, .4, 0.0, false, Quality.WARN, "Hold still."),
            Case(true, -10.0, 9.0, .4, 0.0, false, Quality.FAIL, "Tilted left. Rotate the mount to the right."),
            Case(true, 0.0, 19.0, .4, 0.0, false, Quality.FAIL, "Aimed too high. Tilt down."),
            Case(true, 0.0, 60.0, null, 0.0, false, Quality.FAIL, "Aimed too low. Tilt up."),
            Case(true, 0.0, 35.0, -.3, .8, false, Quality.FAIL, "Hands are left of the box. Turn the mount left."),
            Case(true, 0.0, 35.0, .18, .8, false, Quality.WARN, "Hands are right of the box. Turn the mount right."),
            Case(true, 0.0, 35.0, null, 0.0, false, Quality.FAIL, "Show your hands in the box."),
            Case(true, 0.0, 35.0, .04, .8, false, Quality.PASS, "Hold this position."),
            Case(true, 5.2, 27.0, .04, .8, true, Quality.PASS, "Hold this position."),
            Case(true, 5.2, 27.0, .04, .8, false, Quality.WARN, "Tilted right. Rotate the mount to the left."),
        )
        cases.forEach { case ->
            val actual = MountCheckPolicy.advice(case.stable, case.roll, case.pitch, case.balance, case.hands, case.held)
            assertEquals(case.message, case.quality, actual.quality)
            assertEquals(case.message, actual.hint)
        }
        assertTrue(MountHand(.20f, .20f, .33f, .44f).inside)
        assertFalse(MountHand(.01f, .20f, .13f, .44f).inside)
    }
}
