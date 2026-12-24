import "package:stateaction_collector/src/core/common/utils/app_url_launcher.dart";
import "package:stateaction_collector/src/core/common/utils/extensions.dart";
import "package:stateaction_collector/src/core/common/widgets/pressable.dart";
import "package:stateaction_collector/src/core/config/constants/app_constants.dart";
import "package:stateaction_collector/src/core/theme/app_spacing.dart";
import "package:stateaction_collector/src/services/app_info/app_info.dart";
import "package:flutter/material.dart";

class ProfileFooter extends StatelessWidget {
  const ProfileFooter({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
      child: Column(
        spacing: AppSpacing.md,
        children: [
          Row(
            spacing: AppSpacing.sm,
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Container(
                height: 0.5,
                width: 36,
                color: context.colors.textPrimary,
              ),
              Text("v${AppInfo.displayVersion}"),
              Container(
                height: 0.5,
                width: 36,
                color: context.colors.textPrimary,
              ),
            ],
          ),
          Pressable(
            behavior: HitTestBehavior.opaque,
            semanticLabel: "View StateAction source code on GitHub",
            onTap: () => AppUrlLauncher.launchUrl(AppConstants.sourceRepo),
            child: Column(
              spacing: AppSpacing.xsPlus,
              children: [
                Text(
                  "StateAction repository on GitHub",
                  textAlign: TextAlign.center,
                  style: context.textTheme.bodyXs.copyWith(
                    color: context.colors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
