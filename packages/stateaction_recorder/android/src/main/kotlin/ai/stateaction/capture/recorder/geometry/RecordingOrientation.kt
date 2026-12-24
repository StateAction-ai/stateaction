package ai.stateaction.capture.recorder.geometry

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.display.DisplayManager
import android.os.Handler
import android.os.Looper
import android.view.Display
import android.view.Surface
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.hypot

/**
 * Resolves the clockwise quarter-turn (0, 90, 180, 270) required to rotate raw camera sensor pixels
 * into an upright saved video raster using gravity at recording start.
 *
 * Locked once per take so every frame in the take shares a single upright raster and pinhole calibration.
 */
object RecordingOrientation {
    /** Minimum in-plane gravity magnitude (m/s^2) before treating the device as lying flat. */
    const val MIN_IN_PLANE_GRAVITY_MPS2 = 2.0
    const val GRAVITY_SAMPLE_TIMEOUT_MS = 150L

    /**
     * Converts Android gravity / accelerometer reading (gx, gy, gz) in natural-portrait device coordinates
     * (+X right, +Y up, +Z out of screen) to the device's CCW rotation from natural portrait (0, 90, 180, 270),
     * matching [Surface.ROTATION_0]/[Surface.ROTATION_90]/[Surface.ROTATION_180]/[Surface.ROTATION_270].
     *
     * Returns null when the reading is non-finite or the phone is nearly flat (gravity almost purely along Z).
     */
    fun deviceRotationCcwFromGravity(gx: Float, gy: Float, gz: Float): Int? {
        if (!gx.isFinite() || !gy.isFinite() || !gz.isFinite()) return null
        val inPlane = hypot(gx.toDouble(), gy.toDouble())
        if (inPlane < MIN_IN_PLANE_GRAVITY_MPS2) return null
        return if (abs(gy) >= abs(gx)) {
            if (gy >= 0f) 0 else 180
        } else {
            if (gx >= 0f) 90 else 270
        }
    }

    fun displayRotationToCcwDegrees(surfaceRotation: Int): Int = when (surfaceRotation) {
        Surface.ROTATION_90 -> 90
        Surface.ROTATION_180 -> 180
        Surface.ROTATION_270 -> 270
        else -> 0
    }

    /**
     * Computes the clockwise rotation (0, 90, 180, 270) to apply to raw sensor frames so the encoded
     * video is upright.
     *
     * Uses Android's Camera2 sensor-orientation convention:
     * - Rear-facing camera: `(sensorOrientation - deviceCcw + 360) % 360`
     * - Front-facing camera: `(sensorOrientation + deviceCcw) % 360`
     */
    fun uprightRotationCwDegrees(
        sensorOrientation: Int,
        lensFacingBack: Boolean,
        gravity: FloatArray?,
        displayRotationDegreesCcw: Int = 0,
    ): Int {
        val normSensor = ((sensorOrientation % 360) + 360) % 360
        require(normSensor in setOf(0, 90, 180, 270)) { "Unsupported sensor orientation $sensorOrientation" }
        val normDisplay = ((displayRotationDegreesCcw % 360) + 360) % 360
        require(normDisplay in setOf(0, 90, 180, 270)) { "Unsupported display rotation $displayRotationDegreesCcw" }
        val deviceCcw = gravity
            ?.takeIf { it.size >= 3 }
            ?.let { deviceRotationCcwFromGravity(it[0], it[1], it[2]) }
            ?: normDisplay
        val raw = if (lensFacingBack) normSensor - deviceCcw else normSensor + deviceCcw
        return ((raw % 360) + 360) % 360
    }

    fun currentDisplayRotationCcwDegrees(context: Context): Int {
        val dm = context.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager ?: return 0
        val display = dm.getDisplay(Display.DEFAULT_DISPLAY) ?: return 0
        return displayRotationToCcwDegrees(display.rotation)
    }

    /**
     * Samples one gravity reading (falling back to accelerometer) with a bounded timeout on [handler].
     * Returns null if unavailable or if called on [handler]'s own looper thread.
     */
    fun sampleGravity(
        sensors: SensorManager,
        handler: Handler,
        timeoutMs: Long = GRAVITY_SAMPLE_TIMEOUT_MS,
    ): FloatArray? {
        if (handler.looper == Looper.myLooper()) return null
        val sensor = sensors.getDefaultSensor(Sensor.TYPE_GRAVITY)
            ?: sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
            ?: return null
        val latch = CountDownLatch(1)
        val sample = AtomicReference<FloatArray?>(null)
        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                if (event.values.size >= 3 &&
                    sample.compareAndSet(null, floatArrayOf(event.values[0], event.values[1], event.values[2]))
                ) {
                    latch.countDown()
                }
            }

            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
        }
        val registered = try {
            sensors.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_FASTEST, handler)
        } catch (_: Throwable) {
            false
        }
        if (!registered) return null
        return try {
            latch.await(timeoutMs, TimeUnit.MILLISECONDS)
            sample.get()
        } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            sample.get()
        } finally {
            try {
                sensors.unregisterListener(listener)
            } catch (_: Throwable) {
            }
        }
    }
}
