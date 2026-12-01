package ai.stateaction.capture.recorder.session

import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.sqrt

internal data class MountHand(val left: Float, val top: Float, val right: Float, val bottom: Float, val palmX: Float = (left + right) / 2f) {
    val inside: Boolean get() = left >= .12f && right <= .88f && top >= .18f && bottom <= .91f
    fun asRow() = listOf(left, top, right, bottom)
}

internal object MountCheckPolicy {
    const val VERSION = "mount-check.v1"
    const val SAMPLE_US = 10_000
    const val HOLD_NS = 1_500_000_000L
    const val MAX_GAP_NS = 750_000_000L
    const val MOTION_WINDOW_NS = 1_000_000_000L
    const val HAND_WINDOW_NS = 2_000_000_000L
    const val LOW_PASS_SECONDS = .15
    const val GRAVITY_NOMINAL = 9.81
    const val GRAVITY_TOLERANCE = .4
    const val MAX_GYRO_DEG_S = 3.0
    const val MAX_SPREAD_DEG = .7
    const val MIN_HORIZONTAL_COMPONENT = .26
    const val ROLL_PASS_DEG = 4.0
    const val ROLL_WARN_DEG = 8.0
    const val PITCH_PASS_LOW = 28.0
    const val PITCH_PASS_HIGH = 48.0
    const val PITCH_WARN_LOW = 20.0
    const val PITCH_WARN_HIGH = 58.0
    const val ANGLE_HYSTERESIS_DEG = 1.5
    const val BALANCE_PASS = .12
    const val BALANCE_WARN = .22
    const val HAND_VISIBILITY = .60
    const val ZONE_PASS = .70
    const val ZONE_WARN = .40

    data class Vector(val x: Double, val y: Double, val z: Double) {
        val norm: Double get() = sqrt(x * x + y * y + z * z)
        fun unit(): Vector = scale(1 / norm)
        fun scale(n: Double) = Vector(n * x, n * y, n * z)
        operator fun plus(other: Vector) = Vector(x + other.x, y + other.y, z + other.z)
        fun dot(other: Vector) = x * other.x + y * other.y + z * other.z
        fun asRow() = listOf(x, y, z)
    }

    data class Angles(val pitch: Double, val roll: Double?, val levelRoll: Double?)

    /** Android device coordinates are portrait-fixed, with +Y up and +Z out of the screen. */
    fun cameraVector(g: Vector, sensorOrientation: Int): Vector = when (sensorOrientation) {
        90 -> Vector(-g.y, -g.x, -g.z)
        180 -> Vector(-g.x, g.y, -g.z)
        270 -> Vector(g.y, g.x, -g.z)
        else -> Vector(g.x, -g.y, -g.z)
    }

    fun angles(up: Vector): Angles {
        val unit = up.unit()
        val pitch = -Math.toDegrees(asin(unit.z.coerceIn(-1.0, 1.0)))
        val roll = if (hypot(unit.x, unit.y) < MIN_HORIZONTAL_COMPONENT) null
            else Math.toDegrees(atan2(unit.x, -unit.y))
        // The two landscape orientations differ by 180°. Both can be level.
        val levelRoll = roll?.let { ((it + 270.0) % 180.0) - 90.0 }
        return Angles(pitch, roll, levelRoll)
    }

    fun median(values: List<Double>): Double? {
        if (values.isEmpty()) return null
        val sorted = values.sorted()
        val middle = values.size / 2
        return if (values.size % 2 == 0) (sorted[middle - 1] + sorted[middle]) / 2 else sorted[middle]
    }

    enum class Quality { PASS, WARN, FAIL }
    data class Advice(val quality: Quality, val hint: String)

    fun advice(stationary: Boolean, roll: Double?, pitch: Double?, balance: Double?, zone: Double, held: Boolean): Advice {
        val pad = if (held) ANGLE_HYSTERESIS_DEG else 0.0
        if (!stationary) return Advice(Quality.WARN, "Hold still.")
        if (roll == null) return Advice(Quality.WARN, "Level the mount in the preview.")
        if (abs(roll) > ROLL_PASS_DEG + pad) {
            val quality = if (abs(roll) > ROLL_WARN_DEG) Quality.FAIL else Quality.WARN
            val hint = if (roll < 0) "Tilted left. Rotate the mount to the right."
                else "Tilted right. Rotate the mount to the left."
            return Advice(quality, hint)
        }
        if (pitch == null) return Advice(Quality.WARN, "Check the mount angle in the preview.")
        if (pitch < PITCH_PASS_LOW - pad || pitch > PITCH_PASS_HIGH + pad) {
            val quality = if (pitch < PITCH_WARN_LOW || pitch > PITCH_WARN_HIGH) Quality.FAIL else Quality.WARN
            return Advice(quality, if (pitch < PITCH_PASS_LOW) "Aimed too high. Tilt down." else "Aimed too low. Tilt up.")
        }
        if (balance != null && abs(balance) > BALANCE_PASS) {
            val quality = if (abs(balance) > BALANCE_WARN) Quality.FAIL else Quality.WARN
            return Advice(quality, if (balance < 0) "Hands are left of the box. Turn the mount left."
                else "Hands are right of the box. Turn the mount right.")
        }
        if (balance == null || zone < ZONE_PASS) return Advice(
            if (zone < ZONE_WARN) Quality.FAIL else Quality.WARN, "Show your hands in the box.",
        )
        return Advice(Quality.PASS, "Hold this position.")
    }

    data class Motion(
        val stationary: Boolean, val vector: Vector?, val pitch: Double?, val roll: Double?, val cameraRoll: Double?,
        val pitchStd: Double?, val rollStd: Double?, val rate: Double?,
    )

    class MotionWindow {
        private data class Gravity(val time: Long, val rawNorm: Double, val filtered: Vector)
        private val gravity = ArrayDeque<Gravity>()
        private val gyro = ArrayDeque<Pair<Long, Double>>()
        private var lastTime = 0L
        private var lowPass: Vector? = null

        fun addGravity(time: Long, value: Vector) {
            if (time <= lastTime || !value.norm.isFinite() || value.norm < .01) return
            val alpha = exp(-((time - lastTime) / 1e9) / LOW_PASS_SECONDS)
            val filtered = lowPass?.scale(alpha)?.plus(value.scale(1 - alpha)) ?: value
            lowPass = filtered
            lastTime = time
            gravity.addLast(Gravity(time, value.norm, filtered))
            trim(time)
        }

        fun addGyro(time: Long, speedRadS: Double) {
            if (speedRadS.isFinite()) gyro.addLast(time to Math.toDegrees(speedRadS))
            trim(time)
        }

        private fun trim(time: Long) {
            while (gravity.isNotEmpty() && (time - gravity.first().time > MOTION_WINDOW_NS || gravity.size > 256)) gravity.removeFirst()
            while (gyro.isNotEmpty() && (time - gyro.first().first > MOTION_WINDOW_NS || gyro.size > 256)) gyro.removeFirst()
        }

        fun read(time: Long, orientation: Int): Motion {
            trim(time)
            if (gravity.isEmpty()) return Motion(false, null, null, null, null, null, null, null)
            val vector = cameraVector(checkNotNull(lowPass), orientation)
            val values = gravity.map { angles(cameraVector(it.filtered, orientation)) }
            val pitch = median(values.map { it.pitch })
            val roll = median(values.mapNotNull { it.levelRoll })
            val span = gravity.last().time - gravity.first().time
            val spread = gravity.maxOf {
                Math.toDegrees(acos(it.filtered.unit().dot(lowPass!!.unit()).coerceIn(-1.0, 1.0)))
            }
            val stationary = span >= 850_000_000L && gyro.isNotEmpty() &&
                gravity.all { abs(it.rawNorm - GRAVITY_NOMINAL) <= GRAVITY_TOLERANCE } &&
                gyro.all { it.second < MAX_GYRO_DEG_S } && spread < MAX_SPREAD_DEG
            return Motion(stationary, vector, pitch, roll, angles(vector).roll,
                std(values.map { it.pitch }), std(values.mapNotNull { it.levelRoll }),
                if (span > 0) (gravity.size - 1) * 1e9 / span else null,
            )
        }

        private fun std(values: List<Double>): Double? {
            if (values.isEmpty()) return null
            val mean = values.average()
            return sqrt(values.sumOf { (it - mean) * (it - mean) } / values.size)
        }
    }
}
