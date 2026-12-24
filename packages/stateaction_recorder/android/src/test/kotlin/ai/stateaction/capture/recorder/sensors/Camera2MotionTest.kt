package ai.stateaction.capture.recorder.sensors

import org.junit.Assert.assertEquals
import org.junit.Test

class Camera2MotionTest {
    @Test fun streamIdsKeepMultipleInstancesIndependent() {
        val ids = listOf("gyro", "gyro_uncalibrated").flatMap { kind ->
            (0..2).map { Camera2Motion.streamId(kind, it) }
        }
        assertEquals(
            listOf("gyro", "gyro_2", "gyro_3", "gyro_uncalibrated", "gyro_uncalibrated_2", "gyro_uncalibrated_3"),
            ids,
        )
    }
}
