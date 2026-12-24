import "package:flutter/material.dart";

class AppAssets {
  static const String logo = "assets/icon/logo_light.png";
  static const String logoDark = "assets/icon/logo_dark.png";

  /// Light-theme logo PNG ([logo]) vs dark-theme ([logoDark]).
  static String logoForBrightness(Brightness brightness) =>
      brightness == Brightness.dark ? logoDark : logo;

  /// Resolved logo path for [context]'s current [ThemeData.brightness].
  static String logoAsset(BuildContext context) =>
      logoForBrightness(Theme.of(context).brightness);
  static const String lines = "assets/images/ui/vector_perspective.svg";

  // Onboarding images
  static const String wave = "assets/images/ui/wave.svg";
  static const String logoutIcon = "assets/icon/logout.svg";
  static const String googleIcon = "assets/icon/google.svg";

  // Home stats icons
  static const String arrowSquareUpIcon = "assets/icon/arrow-square-up.svg";

  // Bottom nav bar icons
  static const String navHomeIcon = "assets/icon/nav_bar/home.svg";
  static const String navPlusIcon = "assets/icon/nav_bar/plus.svg";

  static const String announcement = "assets/icon/announcements.svg";
}
