import "package:flutter/material.dart";
import "package:stateaction_collector/src/core/common/widgets/app_header_action_button.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/capture_recording_settings_panel/capture_recording_settings_panel.dart";

class CaptureRecordingSettingsHeaderButton extends StatelessWidget {
  const CaptureRecordingSettingsHeaderButton({super.key});

  @override
  Widget build(BuildContext context) {
    return AppHeaderActionButton(
      icon: Icons.tune,
      semanticLabel: "Recording settings",
      onTap: () => CaptureRecordingSettingsPanel.show(context),
    );
  }
}
