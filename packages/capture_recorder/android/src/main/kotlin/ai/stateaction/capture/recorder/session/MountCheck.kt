package ai.stateaction.capture.recorder.session

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.PixelCopy
import android.view.Surface
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import kotlin.math.roundToInt
import kotlin.math.sqrt

internal class MountCheck(context: Context) : SensorEventListener {
    private val app = context.applicationContext
    private val workerThread = HandlerThread("MountCheck").apply { start() }
    private val handler = Handler(workerThread.looper)
    private val manager = app.getSystemService(SensorManager::class.java)
    private var detector: HandLandmarker? = null
    @Volatile private var active = false
    @Volatile private var recordUntil = 0L
    @Volatile private var snapshot: Map<String, Any?> = skipped()
    private val gravitySensor = manager.getDefaultSensor(Sensor.TYPE_GRAVITY)
        ?: manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    private val gyroSensor = manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
    private val motion = MountCheckPolicy.MotionWindow()
    private data class Hands(val timestamp: Long, val boxes: List<MountHand>)
    private val history = ArrayDeque<Hands>()
    private var source: (() -> Input?)? = null
    private var generation = 0L
    private var working = false
    private var attempts = 0
    private var samples = 0
    private var seen = 0
    private var lastNs = 0L
    private var holdSince = 0L
    private var lastRotation: Int? = null

    data class Input(val surface: Surface, val width: Int, val height: Int, val sensorOrientation: Int, val sensorToDisplay: Int, val display: Int)

    fun begin(input: () -> Input?) {
        snapshot = skipped() + mapOf("status" to "checking", "hint" to "Hold your hands where you work.")
        active = true
        recordUntil = 0L
        handler.post {
            generation++
            source = input
            attempts = 0
            samples = 0
            seen = 0
            lastNs = 0L
            holdSince = 0L
            history.clear()
            lastRotation = null
            listOfNotNull(gravitySensor, gyroSensor).forEach {
                manager.registerListener(this, it, MountCheckPolicy.SAMPLE_US, handler)
            }
            handler.removeCallbacks(tick)
            handler.post(tick)
        }
    }

    fun atStart(): Map<String, Any?> {
        if (!active) return skipped() + mapOf("timestamp_elapsed_ns" to SystemClock.elapsedRealtimeNanos().toString(), "user_override" to true)
        val result = snapshot
        val freshness = (result["timestamp_elapsed_ns"] as? String)?.toLongOrNull()
            ?.let { SystemClock.elapsedRealtimeNanos() - it <= MountCheckPolicy.MAX_GAP_NS } == true
        val pass = result["status"] == "pass" && freshness
        return result + mapOf("status" to if (pass) "pass" else "warn", "user_override" to !pass,
            "timestamp_elapsed_ns" to (result["timestamp_elapsed_ns"] ?: SystemClock.elapsedRealtimeNanos().toString()))
    }

    fun firstSecondsIfActive() {
        if (active) recordUntil = SystemClock.elapsedRealtimeNanos() + 5_000_000_000L
    }

    fun latest(): Map<String, Any?> {
        val result = snapshot
        val timestamp = result["timestamp_elapsed_ns"] as? String ?: return result
        if (SystemClock.elapsedRealtimeNanos() - timestamp.toLong() <= MountCheckPolicy.MAX_GAP_NS) return result
        return result + mapOf("status" to "warn", "hint" to "Check the preview yourself or check the mount again.", "hands" to emptyList<Any>(), "hands_visible" to null)
    }
    fun recordingReminder(): Boolean = active && recordUntil > SystemClock.elapsedRealtimeNanos() &&
        latest().let { it["status"] == "warn" && it["hands_visible"] == false }

    fun close() {
        active = false
        handler.post {
            generation++
            source = null
            handler.removeCallbacks(tick)
            manager.unregisterListener(this)
            detector?.close()
            detector = null
            workerThread.quitSafely()
        }
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.values.size < 3) return
        val n = MountCheckPolicy.Vector(event.values[0].toDouble(), event.values[1].toDouble(), event.values[2].toDouble())
        if (event.sensor === gravitySensor) motion.addGravity(event.timestamp, n)
        if (event.sensor === gyroSensor) motion.addGyro(event.timestamp, n.norm)
    }
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private val tick = object : Runnable {
        override fun run() {
            if (!active) return
            if (recordUntil > 0 && SystemClock.elapsedRealtimeNanos() >= recordUntil) {
                active = false
                manager.unregisterListener(this@MountCheck)
                return
            }
            if (!working) {
                val preview = source?.invoke()
                if (preview != null && preview.surface.isValid) sample(preview)
            }
            handler.postDelayed(this, 180)
        }
    }

    private fun sample(input: Input) {
        val image = Bitmap.createBitmap(320, (320.0 * input.height / input.width).roundToInt(), Bitmap.Config.ARGB_8888)
        val epoch = generation
        working = true
        attempts++
        try {
            PixelCopy.request(input.surface, image, { result ->
                try {
                    if (!active || epoch != generation) return@request
                    if (result == PixelCopy.SUCCESS) observe(input, detect(image, input.sensorToDisplay))
                    else if (attempts > 5 && samples == 0) unavailable()
                } catch (_: Exception) {
                    unavailable()
                } catch (_: LinkageError) {
                    unavailable()
                } finally {
                    image.recycle()
                    working = false
                }
            }, handler)
        } catch (_: IllegalArgumentException) {
            image.recycle()
            working = false
            if (attempts > 5 && samples == 0) unavailable()
        }
    }

    private fun detect(image: Bitmap, rotation: Int): List<MountHand> {
        val model = detector ?: HandLandmarker.createFromOptions(app,
            HandLandmarker.HandLandmarkerOptions.builder()
                .setBaseOptions(BaseOptions.builder().setModelAssetPath("hand_landmarker.task").setDelegate(Delegate.CPU).build())
                .setNumHands(2).setMinHandDetectionConfidence(.5f).setMinHandPresenceConfidence(.5f)
                .build()).also { detector = it }
        val rotated = if (rotation == 0) image else Bitmap.createBitmap(
            image, 0, 0, image.width, image.height, Matrix().apply { postRotate(rotation.toFloat()) }, true,
        )
        try {
            BitmapImageBuilder(rotated).build().use { media ->
                return model.detect(media).landmarks().mapNotNull { points ->
                    if (points.size != 21 || points.any { !it.x().isFinite() || !it.y().isFinite() }) null
                    else MountHand(points.minOf { it.x() }, points.minOf { it.y() }, points.maxOf { it.x() }, points.maxOf { it.y() }, (points[0].x() + points[9].x()) / 2f)
                }
            }
        } finally {
            if (rotated !== image) rotated.recycle()
        }
    }

    private fun observe(input: Input, hands: List<MountHand>) {
        val now = SystemClock.elapsedRealtimeNanos()
        if (lastNs == 0L || now - lastNs > MountCheckPolicy.MAX_GAP_NS || lastRotation != input.display) {
            history.clear()
            holdSince = 0L
        }
        lastRotation = input.display
        lastNs = now
        samples++
        if (hands.isNotEmpty()) seen++
        history.addLast(Hands(now, hands))
        while (history.isNotEmpty() && now - history.first().timestamp > MountCheckPolicy.HAND_WINDOW_NS) history.removeFirst()
        val visible = history.count { it.boxes.isNotEmpty() }.toDouble() / history.size
        val zone = history.count { entry -> entry.boxes.any(MountHand::inside) }.toDouble() / history.size
        val palms = history.flatMap { row -> row.boxes.map { it.palmX.toDouble() } }
        val balance = if (visible >= MountCheckPolicy.HAND_VISIBILITY) MountCheckPolicy.median(palms)?.minus(.5)?.coerceIn(-.5, .5) else null
        val level = motion.read(now, input.sensorOrientation)
        val wasPass = snapshot["status"] == "pass"
        val advice = MountCheckPolicy.advice(level.stationary, level.roll, level.pitch, balance, zone, wasPass)
        if (advice.quality == MountCheckPolicy.Quality.PASS) {
            if (holdSince == 0L) holdSince = now
        } else {
            holdSince = 0L
        }
        val pass = holdSince > 0L && now - holdSince >= MountCheckPolicy.HOLD_NS
        snapshot = mapOf(
            "status" to if (pass) "pass" else "warn", "hint" to if (pass) "Mount looks good." else advice.hint,
            "timestamp_elapsed_ns" to now.toString(), "hands_seen_fraction" to seen.toDouble() / samples,
            "hand_in_zone_fraction" to zone, "zone_hit" to (zone >= MountCheckPolicy.ZONE_PASS),
            "hands_visible" to hands.isNotEmpty(), "balance_x_offset" to balance,
            "left_count" to palms.count { it < .5 }, "right_count" to palms.count { it >= .5 },
            "pitch_degrees" to level.pitch, "roll_degrees" to level.roll, "camera_axis_roll_degrees" to level.cameraRoll,
            "gravity_camera_xyz_m_s2" to level.vector?.asRow(), "stationary" to level.stationary,
            "pitch_std_degrees" to level.pitchStd, "roll_std_degrees" to level.rollStd, "samples" to samples,
            "hands" to hands.map(MountHand::asRow), "display_rotation_degrees" to input.display,
            "sensor_orientation_degrees" to input.sensorOrientation,
            "threshold_version" to MountCheckPolicy.VERSION, "pass_timestamp_elapsed_ns" to if (pass)
                (snapshot["pass_timestamp_elapsed_ns"] ?: now.toString()) else null,
            "gravity_sensor" to gravitySensor?.let { sensor ->
                mapOf("name" to sensor.name, "vendor" to sensor.vendor, "version" to sensor.version,
                    "type" to sensor.type, "requested_period_us" to MountCheckPolicy.SAMPLE_US, "rate_hz" to level.rate)
            },
        )
    }

    private fun unavailable() {
        snapshot = skipped() + mapOf(
            "status" to "warn", "hint" to "Hand check unavailable. Check the preview yourself.",
            "timestamp_elapsed_ns" to SystemClock.elapsedRealtimeNanos().toString(),
        )
    }

    companion object {
        fun skipped(): Map<String, Any?> = mapOf(
            "status" to "skip", "timestamp_elapsed_ns" to null, "hands_seen_fraction" to null,
            "zone_hit" to null, "hands_visible" to null, "pitch_degrees" to null, "roll_degrees" to null,
            "samples" to 0, "hands" to emptyList<Any>(), "hint" to null, "threshold_version" to MountCheckPolicy.VERSION,
        )
    }
}
