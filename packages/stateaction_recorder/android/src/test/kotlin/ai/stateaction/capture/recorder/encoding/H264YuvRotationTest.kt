package ai.stateaction.capture.recorder.encoding

import ai.stateaction.capture.recorder.geometry.SavedRaster
import org.junit.Assert.assertEquals
import org.junit.Test
import java.nio.ByteBuffer

class H264YuvRotationTest {
    private data class StrideConfig(
        val srcPs: Int,
        val srcPad: Int,
        val dstPs: Int,
        val dstPad: Int,
        val srcOff: Int,
        val dstOff: Int,
    )

    @Test fun copyPlaneMatchesSavedRasterForAllQuarterTurnsAndStrides() {
        val srcW = 6
        val srcH = 4
        val strideConfigs = listOf(
            StrideConfig(1, 0, 1, 0, 0, 0),
            StrideConfig(1, 3, 1, 5, 7, 11),
            StrideConfig(2, 4, 2, 6, 3, 5),
            StrideConfig(2, 2, 1, 3, 1, 2),
            StrideConfig(1, 2, 2, 4, 2, 1),
        )
        for (rot in listOf(0, 90, 180, 270)) {
            val raster = SavedRaster(srcW, srcH, rotationCwDegrees = rot)
            val dstW = raster.savedWidth
            val dstH = raster.savedHeight
            for (cfg in strideConfigs) {
                val (srcPs, srcPad, dstPs, dstPad, srcOff, dstOff) = cfg
                val srcRowStride = srcW * srcPs + srcPad
                val dstRowStride = dstW * dstPs + dstPad
                val srcBuf = ByteBuffer.allocate(srcOff + srcH * srcRowStride + 16)
                val dstBuf = ByteBuffer.allocate(dstOff + dstH * dstRowStride + 16)
                // Fill source pixels with unique byte values (1..24)
                for (sy in 0 until srcH) {
                    for (sx in 0 until srcW) {
                        val v = (sy * srcW + sx + 1).toByte()
                        srcBuf.put(srcOff + sy * srcRowStride + sx * srcPs, v)
                    }
                }
                H264RgbEncoder.copyPlane(
                    src = srcBuf,
                    srcOffset = srcOff,
                    srcWidth = srcW,
                    srcHeight = srcH,
                    srcRowStride = srcRowStride,
                    srcPixelStride = srcPs,
                    dst = dstBuf,
                    dstOffset = dstOff,
                    dstRowStride = dstRowStride,
                    dstPixelStride = dstPs,
                    rotationCwDegrees = rot,
                )
                for (sy in 0 until srcH) {
                    for (sx in 0 until srcW) {
                        val expected = (sy * srcW + sx + 1).toByte()
                        val p = raster.mapPoint(sx.toDouble(), sy.toDouble())
                        val dx = Math.round(p[0]).toInt()
                        val dy = Math.round(p[1]).toInt()
                        val actual = dstBuf.get(dstOff + dy * dstRowStride + dx * dstPs)
                        assertEquals("rot=$rot cfg=$cfg ($sx,$sy)->($dx,$dy)", expected, actual)
                    }
                }
            }
        }
    }

    @Test fun encoderProfileRotatedSwapsDimensionsOnlyOnQuarterTurns() {
        val hw = H264EncoderProfile.HARDWARE
        assertEquals(1920 to 1080, hw.rotated(0).let { it.width to it.height })
        assertEquals(1080 to 1920, hw.rotated(90).let { it.width to it.height })
        assertEquals(1920 to 1080, hw.rotated(180).let { it.width to it.height })
        assertEquals(1080 to 1920, hw.rotated(270).let { it.width to it.height })
    }
}
