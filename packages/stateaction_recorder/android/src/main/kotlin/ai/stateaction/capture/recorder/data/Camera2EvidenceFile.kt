package ai.stateaction.capture.recorder.data

import ai.stateaction.capture.recorder.data.h264.CaptureProtocol
import ai.stateaction.capture.recorder.finalization.AtomicFiles
import java.io.File
import java.io.FileOutputStream

/** Writer-thread-only stream. Completed recordings seal its original bytes as recorder metadata. */
internal class Camera2EvidenceFile(private val directory: File) {
    private val partial = File(directory, FILE_NAME + ".part")
    private val raw = FileOutputStream(partial)
    private val output = raw.writer(Charsets.UTF_8).buffered(64 * 1024)

    fun write(line: Map<String, Any?>) {
        output.write(CaptureProtocol.json(line))
        output.newLine()
    }

    fun finish(terminal: Map<String, Any?>) {
        try {
            write(terminal)
            output.flush()
            raw.fd.sync()
        } finally {
            output.close()
        }
        check(partial.renameTo(File(directory, FILE_NAME))) { "Could not publish the Camera2 evidence file" }
        AtomicFiles.syncDirectoryReporting(directory)
    }

    fun abort() { output.close() }

    companion object {
        const val FILE_NAME = "camera2-evidence.jsonl"
        const val SCHEMA = "stateaction.capture.android_camera2_evidence.v2"
    }
}
