import "dart:async";

import "package:stateaction_collector/src/core/common/formatters/format_date.dart";
import "package:stateaction_collector/src/core/common/utils/extensions.dart";
import "package:stateaction_collector/src/core/common/widgets/pressable.dart";
import "package:stateaction_collector/src/core/router/app_router.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/exit_capture_recorder_warning_dialog.dart";
import "package:stateaction_collector/src/core/theme/app_radii.dart";
import "package:stateaction_collector/src/core/theme/app_spacing.dart";
import "package:flutter/material.dart";
import "package:flutter/services.dart";
import "package:provider/provider.dart";
import "package:stateaction_recorder/stateaction_recorder.dart";

class ArStatusBar extends StatelessWidget {
  const ArStatusBar({super.key});

  @override
  Widget build(BuildContext context) {
    final isRecording = context.select<CaptureRecorderProvider, bool>(
      (arp) => arp.isRecording,
    );
    final isPaused = context.select<CaptureRecorderProvider, bool>(
      (arp) => arp.isPaused,
    );
    final showSessionChrome = isRecording || isPaused;
    final recordingDuration = context.select<CaptureRecorderProvider, Duration>(
      (arp) => arp.recordingDuration,
    );
    final lens = context.select<CaptureRecorderProvider, String?>(
      (arp) => arp.cameraLens,
    );
    final arp = context.read<CaptureRecorderProvider>();

    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.md,
      ),
      decoration: BoxDecoration(
        color: context.darkColors.surfaceSecondary.withValues(alpha: 0.8),
        borderRadius: BorderRadius.circular(AppRadii.md),
        border: Border.all(color: context.darkColors.borderDefault, width: 1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Pressable(
            pressedScale: 0.9,
            onTap: () {
              if (showSessionChrome) {
                unawaited(_showDiscardDialog(context, arp));
              } else {
                AppRouter.pop();
              }
            },
            child: Container(
              width: 28,
              height: 28,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: context.darkColors.textSecondary.withValues(alpha: 0.2),
              ),
              child: Icon(
                Icons.close,
                size: 16,
                color: context.darkColors.textSecondary,
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          if (lens != null) ...[
            Icon(
              lens == "ultrawide"
                  ? Icons.camera_alt_outlined
                  : Icons.warning_amber,
              size: 16,
              color: lens == "ultrawide"
                  ? context.darkColors.textPrimary
                  : context.darkColors.yellow,
            ),
            const SizedBox(width: AppSpacing.xsPlus),
            Text(
              switch (lens) {
                "ultrawide" => "Ultrawide",
                "simulation" => "Simulated camera",
                "default_rear" => "Default lens. Ultrawide unverified.",
                _ => "Rear lens. Ultrawide unverified.",
              },
              style: context.darkTextTheme.headSm.copyWith(
                color: lens == "ultrawide"
                    ? context.darkColors.textPrimary
                    : context.darkColors.yellow,
              ),
            ),
            const SizedBox(width: AppSpacing.md),
          ],
          if (showSessionChrome) ...[
            Container(
              width: 12,
              height: 12,
              decoration: BoxDecoration(
                color: isPaused
                    ? context.darkColors.yellow
                    : context.darkColors.red,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            Text(
              recordingDuration.formatHmsWithSeconds,
              overflow: TextOverflow.ellipsis,
              style: context.darkTextTheme.bodyLg.copyWith(
                fontFeatures: [const FontFeature.tabularFigures()],
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
          ],
        ],
      ),
    );
  }

  Future<void> _showDiscardDialog(
    BuildContext context,
    CaptureRecorderProvider arp,
  ) async {
    final shouldDiscard = await showDialog<bool>(
      context: context,
      builder: (context) => const ExitCaptureRecorderWarningDialog(),
    );
    if (shouldDiscard == true) {
      HapticFeedback.heavyImpact();
      await arp.cancelRecording();
      AppRouter.pop();
    }
  }
}
