package ai.stateaction.capture.recorder.coordination

/** Constant-space cadence counter for the producer and each saved video sample. */
internal class TimestampRange {
    private var firstNs: Long? = null
    private var lastNs = 0L
    var count = 0L
        private set

    fun record(timestampNs: Long) {
        if (firstNs == null) firstNs = timestampNs
        lastNs = timestampNs
        count++
    }

    fun startOrZero() = firstNs ?: 0L
    fun endOrZero() = lastNs
    fun durationNsOrZero() = lastNs - startOrZero()
}
