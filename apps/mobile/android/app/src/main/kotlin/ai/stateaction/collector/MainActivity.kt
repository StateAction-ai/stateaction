package ai.stateaction.collector

import android.content.Intent
import ai.stateaction.collector.local_playback.LocalPlaybackMethodChannelHandler
import ai.stateaction.collector.content_uri_helper.ContentUriMethodChannelHandler
import ai.stateaction.collector.gallery_manager.GalleryManagerMethodChannelHandler
import ai.stateaction.collector.video_metadata_extractor.VideoMetadataMethodChannelHandler
import ai.stateaction.collector.video_picker.VideoPickerMethodChannelHandler
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine

class MainActivity : FlutterActivity() {

    private var videoPickerHandler: VideoPickerMethodChannelHandler? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        val binaryMessenger = flutterEngine.dartExecutor.binaryMessenger

        LocalPlaybackMethodChannelHandler(applicationContext, binaryMessenger)

        // Content URI Helper Channel
        ContentUriMethodChannelHandler(applicationContext, binaryMessenger)

        // Video Metadata Extractor Channel
        VideoMetadataMethodChannelHandler(applicationContext, binaryMessenger)

        // Video Picker Channel
        videoPickerHandler = VideoPickerMethodChannelHandler(this, binaryMessenger)

        // Gallery Manager Channel
        GalleryManagerMethodChannelHandler(applicationContext, binaryMessenger)

        // AR Recorder lives in the capture_recorder plugin and registers itself
        // through GeneratedPluginRegistrant.
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        super.cleanUpFlutterEngine(flutterEngine)
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        videoPickerHandler?.onActivityResult(requestCode, resultCode, data)
    }
}
