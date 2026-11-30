package ai.stateaction.capture.recorder

import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import androidx.core.content.FileProvider
import java.io.File
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import io.flutter.view.TextureRegistry
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Handles Flutter MethodChannel calls for Camera2 recording operations.
 */
class CaptureRecorderMethodChannelHandler(
    private val activity: Activity,
    binaryMessenger: BinaryMessenger,
    private val textureRegistry: TextureRegistry
) {

    companion object {
        private const val CHANNEL_NAME = "capture_recorder"
    }

    private val recorder = Camera2Recorder(activity, textureRegistry)
    private var originalOrientation: Int? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val controlExecutor: ExecutorService = Executors.newSingleThreadExecutor()

    private val methodChannel: MethodChannel = MethodChannel(binaryMessenger, CHANNEL_NAME)

    init {
        methodChannel.setMethodCallHandler { call, result ->
            when (call.method) {
                "initializeSession" -> handleInitializeSession(call, result)
                "startRecording" -> handleStartRecording(call, result)
                "pauseRecording" -> handlePauseRecording(result)
                "resumeRecording" -> handleResumeRecording(result)
                "cancelRecording" -> handleCancelRecording(result)
                "stopRecording" -> handleStopRecording(result)
                "getRecordingState" -> handleGetRecordingState(result)
                "checkMount" -> controlExecutor.execute {
                    val ready = recorder.checkMount()
                    mainHandler.post { result.success(ready) }
                }
                "checkCaptureAvailability" -> handleCheckCameraAvailability(result)
                "exportDeviceCapabilityReport" -> exportDeviceCapabilityReport(result)
                "disposeSession" -> handleDisposeSession(result)
                else -> result.notImplemented()
            }
        }
        println("✅ CaptureRecorderMethodChannelHandler initialized")
    }

    /**
     * Handles initializeSession method call.
     * Must run on main thread because textureRegistry.createSurfaceTexture() requires a Looper.
     */
    private fun handleInitializeSession(call: MethodCall, result: MethodChannel.Result) {
        try {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            val response = recorder.initializeSession(call.arguments)
            result.success(response)
        } catch (e: Exception) {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            e.printStackTrace()
            result.error(
                "INITIALIZATION_ERROR",
                e.message ?: "Failed to open the camera session",
                null
            )
        }
    }

    /**
     * Handles startRecording method call.
     */
    private fun handleStartRecording(call: MethodCall, result: MethodChannel.Result) {
        if (originalOrientation != null) {
            result.success(mapOf("success" to false, "error" to "A recording is already active."))
            return
        }
        originalOrientation = activity.requestedOrientation
        activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LOCKED
        runBackgroundAction(
            action = { recorder.startRecording(call.arguments) },
            errorCode = "START_RECORDING_ERROR",
            errorMessage = "Failed to start recording",
            result = result,
            onSettled = { if (it?.get("success") != true) releaseOrientation() },
        )
    }

    private fun handlePauseRecording(result: MethodChannel.Result) {
        runBackgroundAction(
            action = { recorder.pauseRecording() },
            errorCode = "PAUSE_RECORDING_ERROR",
            errorMessage = "Failed to pause recording",
            result = result
        )
    }

    private fun handleResumeRecording(result: MethodChannel.Result) {
        runBackgroundAction(
            action = { recorder.resumeRecording() },
            errorCode = "RESUME_RECORDING_ERROR",
            errorMessage = "Failed to resume recording",
            result = result
        )
    }

    private fun handleCancelRecording(result: MethodChannel.Result) {
        runBackgroundAction(
            action = { recorder.cancelRecording() },
            errorCode = "CANCEL_RECORDING_ERROR",
            errorMessage = "Failed to cancel recording",
            result = result,
            onSettled = { releaseOrientation() },
        )
    }

    /**
     * Handles stopRecording method call.
     */
    private fun handleStopRecording(result: MethodChannel.Result) {
        runBackgroundAction(
            action = { recorder.stopRecording() },
            errorCode = "STOP_RECORDING_ERROR",
            errorMessage = "Failed to stop recording",
            result = result,
            onSettled = { releaseOrientation() },
        )
    }

    private fun runBackgroundAction(
        action: () -> Map<String, Any?>,
        errorCode: String,
        errorMessage: String,
        result: MethodChannel.Result,
        onSettled: (Map<String, Any?>?) -> Unit = {},
    ) {
        controlExecutor.execute {
            try {
                val response = action()
                mainHandler.post {
                    onSettled(response)
                    result.success(response)
                }
            } catch (e: Exception) {
                e.printStackTrace()
                mainHandler.post {
                    onSettled(null)
                    result.error(
                        errorCode,
                        e.message ?: errorMessage,
                        null
                    )
                }
            }
        }
    }

    /**
     * Handles getRecordingState method call.
     */
    private fun handleGetRecordingState(result: MethodChannel.Result) {
        try {
            val response = recorder.getRecordingState()
            result.success(response)
        } catch (e: Exception) {
            e.printStackTrace()
            result.error(
                "STATE_ERROR",
                e.message ?: "Failed to get recording state",
                null
            )
        }
    }

    /**
     * Handles checkCaptureAvailability method call.
     * Safe to call on main thread — uses the synchronous cached check.
     */
    private fun handleCheckCameraAvailability(result: MethodChannel.Result) {
        try {
            val response = recorder.checkCaptureAvailability()
            result.success(response)
        } catch (e: Exception) {
            e.printStackTrace()
            result.error(
                "CAMERA_AVAILABILITY_ERROR",
                e.message ?: "Failed to check camera availability",
                null
            )
        }
    }

    private fun releaseOrientation() {
        val restore = originalOrientation ?: return
        originalOrientation = null
        activity.requestedOrientation = restore
    }

    private fun handleDisposeSession(result: MethodChannel.Result) {
        runBackgroundAction(
            action = { recorder.disposeSession(); mapOf("success" to true) },
            errorCode = "DISPOSE_ERROR",
            errorMessage = "Failed to close the camera session",
            result = result,
            onSettled = {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                releaseOrientation()
            },
        )
    }

    private fun exportDeviceCapabilityReport(result: MethodChannel.Result) {
        controlExecutor.execute {
            try {
                val directory = File(activity.cacheDir, "capture-capabilities")
                directory.mkdirs()
                val report = File(directory, "camera2-capabilities.json")
                report.writeText(recorder.deviceCapabilityReport())
                val uri = FileProvider.getUriForFile(activity, activity.packageName + ".capture-capability", report)
                val share = Intent(Intent.ACTION_SEND).apply {
                    type = "application/json"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                mainHandler.post {
                    activity.startActivity(Intent.createChooser(share, "Export device capability report"))
                    result.success(null)
                }
            } catch (error: Exception) {
                mainHandler.post { result.error("CAPABILITY_REPORT_FAILED", error.message, null) }
            }
        }
    }

    /**
     * Releases native resources when the hosting activity is torn down.
     * Safe to call multiple times.
     */
    fun dispose() {
        methodChannel.setMethodCallHandler(null)
        controlExecutor.execute {
            try { recorder.disposeSession() }
            finally { mainHandler.post(::releaseOrientation) }
        }
        controlExecutor.shutdown()
    }
}
