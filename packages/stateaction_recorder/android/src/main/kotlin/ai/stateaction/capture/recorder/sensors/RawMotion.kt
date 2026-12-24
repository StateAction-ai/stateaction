package ai.stateaction.capture.recorder.sensors


/**
 * Independent raw motion sensors. Each Android `SensorEvent` becomes exactly one
 * [RawMotionEvent] of one kind: accelerometer and gyroscope values are never paired,
 * re-timestamped, resampled or interpolated.
 */
enum class MotionSensorKind(
    val id: String,
    val topic: String,
    val unit: String,
    /** Android TYPE_ACCELEROMETER includes gravity; the field does not apply to a gyro. */
    val includesGravity: Boolean?,
    val androidStringType: String,
) {
    ACCEL("accel", "/stateaction/imu/accel", "m/s^2", true, "android.sensor.accelerometer"),
    GYRO("gyro", "/stateaction/imu/gyro", "rad/s", null, "android.sensor.gyroscope");
}

/** Clock of `SensorEvent.timestamp`; it is never mapped onto the camera or wall clock here. */
const val MOTION_NATIVE_CLOCK_ID = "android.elapsed_realtime"
const val MOTION_AXES = "android_device"

data class RawMotionEvent(
    val kind: MotionSensorKind,
    /** Per-sensor delivery ordinal within one recording; gaps mean admitted events were lost. */
    val eventId: Long,
    /** Exact original `SensorEvent.timestamp`. */
    val nativeTimestampNs: Long,
    /** `SystemClock.elapsedRealtimeNanos()` read in the callback (delivery, not sample time). */
    val callbackElapsedNs: Long,
    /** `SensorEvent.accuracy` (-1..3), or null when the platform reported something else. */
    val accuracy: Int?,
    val x: Float,
    val y: Float,
    val z: Float,
)
