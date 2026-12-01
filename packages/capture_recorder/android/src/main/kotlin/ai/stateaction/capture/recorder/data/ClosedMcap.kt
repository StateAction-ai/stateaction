package ai.stateaction.capture.recorder.data

import ai.stateaction.capture.source_integrity.FdIdentity
import java.io.File

data class FinishedMcap(val relativePath: String, val identity: FdIdentity?) {
    fun findIn(directory: File): File? =
        File(directory, relativePath).takeIf { it.parentFile == directory && it.isFile }
}
