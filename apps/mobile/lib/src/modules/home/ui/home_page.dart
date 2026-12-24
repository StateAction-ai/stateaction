import "package:stateaction_collector/src/modules/owner_upload/ui/owner_recordings_upload_section.dart";
import "package:stateaction_collector/src/core/common/utils/extensions.dart";
import "package:stateaction_collector/src/core/common/widgets/app_toast.dart";
import "package:stateaction_collector/src/core/common/widgets/app_header.dart";
import "package:stateaction_collector/src/modules/auth/providers/auth_provider.dart";
import "package:stateaction_collector/src/modules/home/ui/widgets/recording_guide_button.dart";
import "package:stateaction_collector/src/core/theme/app_spacing.dart";
import "package:stateaction_collector/src/core/theme/app_type.dart";
import "package:stateaction_collector/src/modules/home/ui/widgets/upload_progress_card.dart";
import "package:stateaction_collector/src/modules/uploaded_videos/providers/uploaded_videos_provider.dart";
import "package:flutter/material.dart";
import "package:provider/provider.dart";

class HomePage extends StatefulWidget {
  static const String routeName = "/home";
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final ap = context.read<AuthProvider>();
      final upv = context.read<UploadedVideosProvider>();

      if (ap.user == null) return;

      if (upv.videos.isEmpty) {
        final err = await upv.getUploadedVideos();
        if (err != null) {
          AppToast.show(title: err.message);
        }
      }
    });
  }

  Future<void> _refreshData(BuildContext context) async {
    final ap = context.read<AuthProvider>();
    final upv = context.read<UploadedVideosProvider>();

    if (ap.user == null) return;

    final hpError = await upv.refresh();

    if (hpError != null) {
      AppToast.show(title: hpError.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: context.w,
      height: context.h,
      color: context.colors.surfacePrimary,
      child: SafeArea(
        child: Scaffold(
          backgroundColor: Colors.transparent,
          appBar: AppHeader(
            text1: "StateAction",
            text2: ".ai",
            customStyle2: context.textTheme.head3XlHandjet.copyWith(
              fontWeight: AppType.bold,
              fontSize: AppType.xl3Plus,
            ),
          ),
          body: RefreshIndicator(
            backgroundColor: context.colors.surfacePrimary,
            color: context.colors.textPrimary,
            onRefresh: () => _refreshData(context),
            child: const SingleChildScrollView(
              physics: AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.fromLTRB(
                AppSpacing.lg,
                AppSpacing.lg,
                AppSpacing.lg,
                AppSpacing.huge,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  RecordingGuideButton(),
                  SizedBox(height: AppSpacing.lg),
                  UploadProgressCard(),
                  OwnerRecordingsUploadSection(),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
