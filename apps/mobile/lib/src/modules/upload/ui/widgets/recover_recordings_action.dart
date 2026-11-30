import "dart:developer" as dev;

import "package:flutter/widgets.dart";
import "package:provider/provider.dart";
import "package:stateaction_collector/src/core/common/widgets/app_confirmation_dialog.dart";
import "package:stateaction_collector/src/core/common/widgets/app_toast.dart";
import "package:stateaction_collector/src/modules/capture_ownership/owner_fence.dart";
import "package:stateaction_collector/src/services/recordings_service/recordings_service.dart";
import "package:stateaction_collector/src/modules/upload/providers/upload_provider.dart";

/// Header overflow action on AddUploadPage that scans
/// `<Documents>/ar_sessions/` for recordings saved on disk but missing from
/// the uploads table, and inserts them as not-started uploads.
///
/// Safety net for the flows where the finalize event can be
/// missed (leader waiting on the follower's STOPPED ack, app backgrounded
/// mid-finalize, …) leaving a take saved-but-untracked. Session dirs live in
/// the app's own Documents container (`documents://` scheme), so the upload
/// service treats recovered rows exactly like freshly recorded ones — no
/// security-scoped URL handling is involved.
class RecoverRecordingsAction {
  RecoverRecordingsAction._();

  /// Ownerless captures (recorded before ownership, by the auth-free build,
  /// or interrupted between Start and owner binding) are never adopted
  /// automatically. This asks the verified active collector to claim them
  /// explicitly; declining leaves them untouched on disk.
  static Future<void> _offerOwnerlessClaim(BuildContext context) async {
    if (!OwnerFence.mayRecover) return;
    final sessions = await RecordingsService.listSessions();
    final ownerless = OwnerFence.ownerlessSessions(
      sessions.map((s) => s.directoryName),
    );
    if (ownerless.isEmpty || !context.mounted) return;
    final n = ownerless.length;
    final noun = n == 1 ? "recording has" : "recordings have";
    final confirmed = await AppConfirmationDialog.show(
      context,
      title: "Claim recordings without an owner?",
      message:
          "$n $noun no recorded owner on this device. Claim only footage you "
          "captured yourself. Claiming binds them to this account "
          "permanently; nothing is deleted if you skip.",
      confirmText: "Claim $n",
      cancelText: "Skip",
    );
    if (!confirmed) return;
    final claimed = await OwnerFence.claimOwnerless(ownerless);
    AppToast.info(
      title: "Claimed $claimed recording${claimed == 1 ? "" : "s"}",
      holdDuration: 4,
    );
  }

  static bool _busy = false;

  static Future<void> run(BuildContext context) async {
    if (_busy) return;
    _busy = true;
    try {
      await _offerOwnerlessClaim(context);
      if (!context.mounted) return;
      final recovered = await context
          .read<UploadProvider>()
          .picker
          .recoverOrphanedSessions();
      if (recovered.isEmpty) {
        AppToast.info(
          title: "No missing recordings",
          description: "Every saved recording is already in your list.",
          holdDuration: 4,
        );
      } else {
        AppToast.success(
          title:
              "Recovered ${recovered.length} recording${recovered.length == 1 ? "" : "s"}",
          description: "Added to your uploads list below.",
          holdDuration: 4,
        );
      }
    } catch (e) {
      dev.log("RecoverRecordingsAction: recovery failed - $e");
      AppToast.error(
        title: "Recovery failed",
        description: "Could not scan for saved recordings. Try again.",
        holdDuration: 4,
      );
    } finally {
      _busy = false;
    }
  }
}
