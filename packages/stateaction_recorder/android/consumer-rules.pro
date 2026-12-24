# Keep MediaCodec classes used for video encoding
-keep class android.media.MediaCodec { *; }
-keep class android.media.MediaFormat { *; }
-keep class android.media.MediaMuxer { *; }

# Keep sensor classes
-keep class android.hardware.Sensor** { *; }

# Keep texture/surface classes
-keep class android.graphics.SurfaceTexture { *; }
-keep class android.view.Surface { *; }
-keep class android.view.SurfaceView { *; }
