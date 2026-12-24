package ai.stateaction.capture.recorder.coordination

import android.graphics.Bitmap
import android.media.MediaCodec
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import ai.stateaction.capture.recorder.data.h264.AnnexB
import ai.stateaction.capture.recorder.session.UltrawideDiscovery
import java.io.File
import java.nio.ByteBuffer

internal object CaptureThumbnail {
    fun write(directory: File, raster: UltrawideDiscovery.Raster, rotation: Int, accessUnit: ByteArray) {
        val temp = File(directory, "thumbnail-sample.mp4.part")
        try {
            val nals = AnnexB.nals(accessUnit)
            val sps = checkNotNull(nals.firstOrNull { AnnexB.type(it) == 7 })
            val pps = checkNotNull(nals.firstOrNull { AnnexB.type(it) == 8 })
            val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, raster.width, raster.height)
            format.setByteBuffer("csd-0", ByteBuffer.wrap(byteArrayOf(0, 0, 0, 1) + sps))
            format.setByteBuffer("csd-1", ByteBuffer.wrap(byteArrayOf(0, 0, 0, 1) + pps))
            val muxer = MediaMuxer(temp.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            try {
                muxer.setOrientationHint(rotation)
                val track = muxer.addTrack(format)
                muxer.start()
                val info = MediaCodec.BufferInfo().apply { set(0, accessUnit.size, 0, MediaCodec.BUFFER_FLAG_KEY_FRAME) }
                muxer.writeSampleData(track, ByteBuffer.wrap(accessUnit), info)
                muxer.stop()
            } finally { muxer.release() }
            val reader = MediaMetadataRetriever()
            try {
                reader.setDataSource(temp.absolutePath)
                val frame = reader.getScaledFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 384, 216) ?: return
                try {
                    File(directory, "thumbnail.jpg").outputStream().use { frame.compress(Bitmap.CompressFormat.JPEG, 78, it) }
                } finally { frame.recycle() }
            } finally { reader.release() }
        } catch (error: Exception) {
            android.util.Log.w("CaptureThumbnail", "Could not decode a capture thumbnail", error)
        } finally {
            temp.delete()
        }
    }
}
