import "package:stateaction_collector/src/core/common/utils/extensions.dart";
import "package:stateaction_collector/src/modules/capture_recorder/ui/widgets/ar_coaching_overlay.dart";
import "package:flutter/material.dart";
import "package:provider/provider.dart";
import "package:stateaction_recorder/stateaction_recorder.dart";

class ArPreviewArea extends StatelessWidget {
  const ArPreviewArea({super.key, this.mountCheck});

  final Map<String, Object?>? mountCheck;

  double _resolvePreviewAspectRatio({
    required int? previewWidth,
    required int? previewHeight,
    required String? recordingResolution,
  }) {
    if (previewWidth != null &&
        previewHeight != null &&
        previewWidth > 0 &&
        previewHeight > 0) {
      return previewWidth / previewHeight;
    }

    final parsedAspectRatio = _tryParseAspectRatio(recordingResolution);
    return parsedAspectRatio ?? (16 / 9);
  }

  double? _tryParseAspectRatio(String? resolution) {
    if (resolution == null) return null;
    final parts = resolution.split("x");
    if (parts.length != 2) return null;

    final width = int.tryParse(parts[0]);
    final height = int.tryParse(parts[1]);
    if (width == null || height == null || width <= 0 || height <= 0) {
      return null;
    }

    return width / height;
  }

  @override
  Widget build(BuildContext context) {
    final state = context.select<CaptureRecorderProvider, CaptureRecorderState>(
      (arp) => arp.state,
    );
    final textureId = context.select<CaptureRecorderProvider, int?>(
      (arp) => arp.textureId,
    );
    final previewWidth = context.select<CaptureRecorderProvider, int?>(
      (arp) => arp.previewWidth,
    );
    final previewHeight = context.select<CaptureRecorderProvider, int?>(
      (arp) => arp.previewHeight,
    );
    final recordingResolution = context
        .select<CaptureRecorderProvider, String?>(
          (arp) => arp.recordingResolution,
        );

    final quarterTurns = context.select<CaptureRecorderProvider, int>(
      (arp) => arp.previewRotation ~/ 90,
    );

    switch (state) {
      case CaptureRecorderState.uninitialized:
      case CaptureRecorderState.initializing:
        return const ArCoachingOverlay();

      case CaptureRecorderState.ready:
      case CaptureRecorderState.recording:
      case CaptureRecorderState.paused:
      case CaptureRecorderState.cancelling:
      case CaptureRecorderState.stopping:
        if (textureId != null) {
          final aspectRatio = _resolvePreviewAspectRatio(
            previewWidth: previewWidth,
            previewHeight: previewHeight,
            recordingResolution: recordingResolution,
          );
          return Center(
            child: AspectRatio(
              aspectRatio: aspectRatio,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  RotatedBox(
                    quarterTurns: quarterTurns,
                    child: Texture(textureId: textureId),
                  ),
                  if (mountCheck != null)
                    IgnorePointer(
                      child: CustomPaint(painter: _MountGuide(mountCheck!)),
                    ),
                ],
              ),
            ),
          );
        }
        return Center(
          child: Text(
            "Camera preview unavailable",
            style: context.darkTextTheme.bodyLg.copyWith(
              color: context.darkColors.textPrimary,
            ),
          ),
        );

      case CaptureRecorderState.error:
        return Center(
          child: Icon(
            Icons.error_outline,
            color: context.darkColors.red,
            size: 64,
          ),
        );

      case CaptureRecorderState.disposed:
        return Center(
          child: Text(
            "Session ended",
            style: context.darkTextTheme.bodyLg.copyWith(
              color: context.darkColors.textPrimary,
            ),
          ),
        );
    }
  }
}

class _MountGuide extends CustomPainter {
  const _MountGuide(this.evidence);
  final Map<String, Object?> evidence;

  @override
  void paint(Canvas canvas, Size size) {
    final pass = evidence["status"] == "pass";
    final color = pass ? const Color(0xff57d69a) : Colors.white;
    final outline = Paint()
      ..color = color.withValues(alpha: 0.86)
      ..strokeWidth = 2
      ..style = PaintingStyle.stroke;
    final work = Rect.fromLTRB(
      size.width * .12,
      size.height * .18,
      size.width * .88,
      size.height * .91,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(work, const Radius.circular(12)),
      outline,
    );
    final hands = (evidence["hands"] as List?) ?? const [];
    for (final entry in hands.whereType<List>()) {
      if (entry.length != 4 || !entry.every((n) => n is num)) continue;
      final box = Rect.fromLTRB(
        (entry[0] as num) * size.width,
        (entry[1] as num) * size.height,
        (entry[2] as num) * size.width,
        (entry[3] as num) * size.height,
      );
      canvas.drawRRect(
        RRect.fromRectAndRadius(box, const Radius.circular(8)),
        outline,
      );
    }
    if (evidence["roll_degrees"] case final num degrees) {
      final center = Offset(size.width / 2, size.height * .10);
      canvas.save();
      canvas.translate(center.dx, center.dy);
      canvas.rotate(degrees * .017453292519943295);
      canvas.drawLine(const Offset(-42, 0), const Offset(42, 0), outline);
      canvas.restore();
      canvas.drawCircle(
        center + Offset((degrees * 2).clamp(-36, 36).toDouble(), 0),
        5,
        outline,
      );
    }
  }

  @override
  bool shouldRepaint(_MountGuide oldDelegate) =>
      oldDelegate.evidence != evidence;
}
