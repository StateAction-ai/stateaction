package ai.stateaction.capture.recorder.sensors

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Copies all platform values in the callback and drains independently of the video cadence. */
internal class Camera2Motion(context: Context) : SensorEventListener {
    private val manager = context.getSystemService(SensorManager::class.java)
    private val thread = HandlerThread("CaptureMotion").apply { start() }
    private val handler = Handler(thread.looper)
    private val pending = ArrayBlockingQueue<Sample>(8192)
    private val states = TYPES.flatMap { (id, type) ->
        val primary = manager.getDefaultSensor(type)
        val alternatives = manager.getSensorList(type)
            .filterNot { it == primary }
            .sortedBy(Sensor::getId)
        listOf(State(streamId(id, 0), type, primary ?: alternatives.firstOrNull())) +
            (if (primary == null) alternatives.drop(1) else alternatives).mapIndexed { index, sensor ->
                State(streamId(id, index + 1), type, sensor)
            }
    }
    private val bySensor = states.mapNotNull { state -> state.sensor?.let { it to state } }.toMap()
    @Volatile private var collecting = false
    @Volatile var overflow = false
        private set

    fun start() {
        barrier {
            collecting = true
            for (state in states) {
                val sensor = state.sensor ?: continue
                state.registration = if (runCatching {
                    manager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_FASTEST, 0, handler)
                }.getOrDefault(false)) "registered" else "failed"
            }
        }
    }

    fun stop() {
        barrier {
            manager.unregisterListener(this)
            collecting = false
        }
        thread.quitSafely()
    }

    private fun barrier(action: () -> Unit) {
        val done = CountDownLatch(1)
        var failure: Throwable? = null
        check(handler.post { try { action() } catch (error: Throwable) { failure = error } finally { done.countDown() } })
        check(done.await(3, TimeUnit.SECONDS)) { "The motion producer did not reach its stop/start barrier" }
        failure?.let { throw it }
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (!collecting) return
        val state = bySensor[event.sensor] ?: return
        val callback = SystemClock.elapsedRealtimeNanos()
        val sample = Sample(state, state.delivered++, event.timestamp, callback, event.accuracy, event.values.copyOf())
        state.observe(sample)
        if (!pending.offer(sample)) {
            state.dropped++
            overflow = true
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    fun drain(limit: Int = 512): List<Sample> = ArrayList<Sample>().also { pending.drainTo(it, limit) }

    fun terminal(): List<Map<String, Any?>> = states.map(State::summary)

    class State(val id: String, private val type: Int, val sensor: Sensor?) {
        var registration = if (sensor == null) "unavailable" else "failed"
        var delivered = 0L
        var written = 0L
        var dropped = 0L
        private var late = 0L
        private var nonMonotonic = 0L
        private var gapCount = 0L
        private var first: Long? = null
        private var last: Long? = null
        private var maxGap: Long? = null
        private val gapThreshold = 2_000L * (sensor?.minDelay ?: 0).coerceAtLeast(1_000)

        fun observe(sample: Sample) {
            val ns = sample.timestampNs
            if (first == null) first = ns
            last?.let { prior ->
                val gap = ns - prior
                if (gap <= 0) nonMonotonic++ else {
                    maxGap = maxOf(maxGap ?: 0L, gap)
                    if (gap > gapThreshold) gapCount++
                }
            }
            last = ns
            if (sample.callbackNs - ns > maxOf(10_000_000L, gapThreshold)) late++
        }

        fun summary(): Map<String, Any?> = mapOf(
            "metadata" to mapOf(
                "sensor_id" to id, "type" to type, "name" to sensor?.name.orEmpty(), "vendor" to sensor?.vendor.orEmpty(),
                "android_sensor_id" to sensor?.id, "wake_up" to sensor?.isWakeUpSensor,
                "range" to (sensor?.maximumRange ?: 0f), "resolution" to (sensor?.resolution ?: 0f),
                "power_ma" to (sensor?.power ?: 0f), "min_delay_us" to (sensor?.minDelay ?: 0),
                "requested_period_us" to SensorManager.SENSOR_DELAY_FASTEST, "registration" to registration,
            ),
            "delivered" to delivered.toString(), "written" to written.toString(), "dropped" to dropped.toString(),
            "effective_rate_hz" to (last?.let { end -> first?.let { end - it } }
                ?.takeIf { it > 0L }?.let { (delivered - 1) * 1e9 / it }),
            "late" to late.toString(), "gap_count" to gapCount.toString(), "non_monotonic" to nonMonotonic.toString(),
            "first_timestamp_ns" to first?.toString(), "last_timestamp_ns" to last?.toString(),
            "maximum_gap_ns" to maxGap?.toString(), "gap_threshold_ns" to gapThreshold.toString(),
        )
    }

    data class Sample(
        val state: State, val index: Long, val timestampNs: Long, val callbackNs: Long, val accuracy: Int,
        val values: FloatArray,
    ) {
        fun row(): Map<String, Any?> = mapOf(
            "kind" to "imu_sample", "sensor_id" to state.id, "event_id" to index.toString(),
            "sensor_timestamp_ns" to timestampNs.toString(), "callback_elapsed_ns" to callbackNs.toString(),
            "accuracy" to accuracy, "values_f32_bits" to values.map { it.toRawBits().toLong() and 0xffffffffL },
        )

        fun calibratedMotion(): RawMotionEvent? {
            val kind = when (state.id) {
                "accel" -> MotionSensorKind.ACCEL
                "gyro" -> MotionSensorKind.GYRO
                else -> return null
            }
            if (values.size < 3 || values.take(3).any { !it.isFinite() }) return null
            return RawMotionEvent(kind, index, timestampNs, callbackNs, accuracy.takeIf { it in -1..3 },
                values[0], values[1], values[2])
        }
    }

    companion object {
        internal fun streamId(kind: String, index: Int): String =
            if (index == 0) kind else kind + "_" + (index + 1)

        private val TYPES = listOf(
            "accel" to Sensor.TYPE_ACCELEROMETER,
            "gyro" to Sensor.TYPE_GYROSCOPE,
            "accel_uncalibrated" to Sensor.TYPE_ACCELEROMETER_UNCALIBRATED,
            "gyro_uncalibrated" to Sensor.TYPE_GYROSCOPE_UNCALIBRATED,
            "gravity" to Sensor.TYPE_GRAVITY,
            "magnetometer" to Sensor.TYPE_MAGNETIC_FIELD,
            "rotation_vector" to Sensor.TYPE_ROTATION_VECTOR,
            "magnetometer_uncalibrated" to Sensor.TYPE_MAGNETIC_FIELD_UNCALIBRATED,
            "linear_acceleration" to Sensor.TYPE_LINEAR_ACCELERATION,
            "game_rotation_vector" to Sensor.TYPE_GAME_ROTATION_VECTOR,
            "geomagnetic_rotation_vector" to Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR,
        )
    }
}
