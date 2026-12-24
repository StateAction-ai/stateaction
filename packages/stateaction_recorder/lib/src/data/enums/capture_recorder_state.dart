/// Enumeration of AR recorder states matching native side.
enum CaptureRecorderState {
  uninitialized,
  initializing,
  ready,
  recording,
  paused,
  cancelling,
  stopping,
  error,
  disposed,
}
