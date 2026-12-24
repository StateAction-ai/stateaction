import "dart:async";

import "package:flutter/material.dart";
import "package:stateaction_recorder/stateaction_recorder.dart";
import "package:provider/provider.dart";
import "package:solar_icons/solar_icons.dart";
import "package:stateaction_collector/src/core/common/utils/extensions.dart";
import "package:stateaction_collector/src/core/common/widgets/app_button/app_button.dart";
import "package:stateaction_collector/src/core/common/widgets/app_button/enums/button_sizes.dart";
import "package:stateaction_collector/src/core/common/widgets/app_button/enums/button_type.dart";
import "package:stateaction_collector/src/core/common/widgets/app_header.dart";
import "package:stateaction_collector/src/core/common/widgets/app_toast.dart";
import "package:stateaction_collector/src/core/theme/app_spacing.dart";
import "package:stateaction_collector/src/core/theme/app_type.dart";
import "package:stateaction_collector/src/modules/capture_recorder/helpers/capture_recorder_launcher.dart";
import "package:stateaction_collector/src/modules/capture/ui/widgets/capture_recordings_section.dart";
import "package:stateaction_collector/src/modules/home/ui/widgets/recording_guide_button.dart";
import "package:stateaction_collector/src/modules/recordings/providers/recordings_provider.dart";
import "package:stateaction_collector/src/services/api/enums/error_type.dart";

/// The whole app shell in a `NO_AUTH_MODE` build: record, then browse and
/// preview what was recorded.
///
/// Replaces `NavigationPage` at `/root`. There is no bottom nav because there
/// are only two surfaces — this page and the MCAP preview it pushes — and no
/// upload library or home feed to switch between. Notably it does *not* port
/// `NavigationPage`'s notification-permission prompt: that exists solely to
/// unblock upload notifications.
class CapturePage extends StatefulWidget {
  static const String routeName = "/capture";

  const CapturePage({super.key});

  @override
  State<CapturePage> createState() => _CapturePageState();
}

class _CapturePageState extends State<CapturePage> with WidgetsBindingObserver {
  bool _launching = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(context.read<RecordingsProvider>().loadSessions());
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // A session can finish finalizing while the app is backgrounded, and sizes
    // only settle once the mcap footer lands — so re-read on the way back in.
    if (state != AppLifecycleState.resumed || !mounted) return;
    unawaited(context.read<RecordingsProvider>().loadSessions());
  }

  Future<void> _startRecording() async {
    if (_launching) return;
    setState(() => _launching = true);

    final (sessionDir, failure) = await CaptureRecorderLauncher.launch(context);

    if (!mounted) return;
    setState(() => _launching = false);

    if (sessionDir == null) {
      // A cancel is a deliberate back-out, and an unsupported device already
      // got its own sheet — neither deserves an error toast.
      if (failure != null && failure.code != ErrorType.cancelled) {
        AppToast.show(title: failure.message, appToastType: AppToastType.error);
      }
      return;
    }

    final provider = context.read<RecordingsProvider>();
    // Show the session straight away, then poll for the mcap footer in the
    // background: only the preview tap is gated on finalization, not the row.
    await provider.loadSessions();
    unawaited(provider.trackFinalization(sessionDir));
  }

  @override
  Widget build(BuildContext context) {
    // Outer Scaffold, background Container and inner transparent Scaffold, the
    // same shell `ProfilePage` uses. In the authed build `NavigationPage`
    // supplies the outer Scaffold (it owns the bottom nav) and `HomePage` the
    // inner one; with no bottom nav this page has to carry both itself, or the
    // background stops short of the screen edges.
    return Scaffold(
      body: Container(
        width: context.w,
        height: context.h,
        color: context.colors.surfacePrimary,
        child: SafeArea(
          child: Scaffold(
            backgroundColor: Colors.transparent,
            appBar: AppHeader(
              text1: "StateAction",
              text2: " Collector",
              customStyle2: context.textTheme.head3XlHandjet.copyWith(
                fontWeight: AppType.bold,
                fontSize: AppType.xl3Plus,
              ),
              actions: [
                IconButton(
                  tooltip: "Export device capability report",
                  icon: const Icon(Icons.ios_share),
                  onPressed: () async {
                    try {
                      await CaptureRecorderChannel.channel.invokeMethod<void>(
                        "exportDeviceCapabilityReport",
                      );
                    } catch (_) {
                      if (context.mounted) {
                        AppToast.show(
                          title: "Device report could not be exported",
                          appToastType: AppToastType.error,
                        );
                      }
                    }
                  },
                ),
              ],
            ),
            // The content scrolls as one column and only the action is pinned —
            // the same footer layout `AddUploadPage` uses for `UploadActions`.
            body: Column(
              children: [
                Expanded(
                  child: RefreshIndicator(
                    backgroundColor: context.colors.surfacePrimary,
                    color: context.colors.textPrimary,
                    onRefresh: () =>
                        context.read<RecordingsProvider>().loadSessions(),
                    child: const SingleChildScrollView(
                      physics: AlwaysScrollableScrollPhysics(),
                      child: Column(
                        children: [
                          Padding(
                            padding: EdgeInsets.fromLTRB(
                              AppSpacing.lg,
                              AppSpacing.lg,
                              AppSpacing.lg,
                              AppSpacing.none,
                            ),
                            child: RecordingGuideButton(),
                          ),
                          AppSpacing.gapLg,
                          CaptureRecordingsSection(),
                        ],
                      ),
                    ),
                  ),
                ),
                AppSpacing.gapXl,
                Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.lg,
                  ).copyWith(bottom: AppSpacing.lg),
                  child: AppButton(
                    key: const ValueKey("start-recording-button"),
                    type: ButtonType.primary,
                    size: ButtonSizes.lg,
                    text: "Open camera",
                    isLoading: _launching,
                    leadingIcon: Icon(
                      SolarIconsOutline.videocameraRecord,
                      size: 20,
                      color: context.colors.textInversePrimary,
                    ),
                    onPressed: () => _startRecording(),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
