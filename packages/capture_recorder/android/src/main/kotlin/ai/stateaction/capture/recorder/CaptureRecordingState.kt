package ai.stateaction.capture.recorder

/**
 * Enumeration of possible states for the AR recording session.
 */
enum class CaptureRecordingState {
    UNINITIALIZED,
    INITIALIZING,
    READY,
    RECORDING,
    PAUSED,
    STOPPING,
    CANCELLING,
    ERROR,
    DISPOSED;

    companion object {
        /**
         * Converts the enum to its string representation for Flutter serialization.
         */
        fun toString(state: CaptureRecordingState): String = state.name
    }
}
