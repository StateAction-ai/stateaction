@../../AGENTS.md

# Coding Practices

## Project layout

- `lib/src/core/` — config, router, theme, shared widgets/utils
- `lib/src/modules/<feature>/` — feature code (`data/`, `providers/`, `ui/`, `view_models/`)
- `lib/src/services/<service>/` — cross-cutting services (api, db, upload, capture_recorder, …)
- `android/app/src/main/kotlin/ai/stateaction/collector/<module>/` — Kotlin native modules

The Camera2 recorder lives in `packages/stateaction_recorder`. The plugin owns the Dart API, Kotlin recorder, channel constants, and recording settings. The Flutter UI lives in `lib/src/modules/capture_recorder/ui/`.

## Two build modes

`NO_AUTH_MODE=true` in `.env` produces an auth-free, upload-free build: record,
MCAP preview and recorder settings only. Read it via `AppConfig.noAuthMode`,
which never throws and fails **closed** — an unreadable `.env` yields the normal
authenticated app.

What differs, and what it means for a change you're making:

- **A smaller provider set.** `main.dart` registers only `CaptureRecorderProvider` and
  `RecordingsProvider` (`_noAuthProviders`). A `context.read<AuthProvider>()` /
  `<UploadProvider>` / `<UploadedVideosProvider>` on a widget reachable from
  `CapturePage`, `ProfilePage` or the MCAP preview throws
  `ProviderNotFoundException` in that build and nowhere else.
- **`/root` builds `CapturePage`, not `NavigationPage`.** Same route path, so
  existing navigation keeps working; there is no bottom nav and no upload tab.
- **The router has no redirect** and `StartupViewModel` skips Better Auth,
  `AuthRepo`, `ConnectivityService` and every upload step.
- **The network is off at the choke point.** `Api.sendRequest` returns a failure
  before building a request, so nothing reaches the wire.

If you touch the auth, upload or startup path, exercise both modes. The
`CapturePage` widget test pins the provider contract — keep it passing rather
than widening the no-auth provider list to make a new read work.

## Android native code

Keep the Kotlin contract and platform implementation independent of Flutter. The
method-channel handler translates calls and callbacks and owns the channel binding.
Register app handlers in `MainActivity.configureFlutterEngine` and attach the
recorder through Flutter's plugin registration.

**Dart side:** each native module has one service under `lib/src/services/` owning a channel-name constant that must exactly match the native constant. Methods return `(value, Failure?)`; `PlatformException.code` maps to `ErrorType`. Error codes are SCREAMING_SNAKE and part of the contract.

Channel and method names are centralised in `lib/src/core/enums/platform_channels.dart` and `lib/src/core/enums/platform_channel_methods.dart` — add them there, don't inline raw strings. Plugin-owned channels are the exception: `capture_recorder` keeps its own in `lib/src/channels/capture_recorder_channels.dart`.

## House rules

- No commented-out code in commits — delete it; git is the archive.
- Empty directories don't survive review.
- Persisted strings (KvStore keys, MCAP topic/schema names, method-channel names) are immutable once shipped; rename the Dart identifier, not the stored value.
- `flutter analyze` must be clean before a change is considered done.
- **No design value is a literal in a widget.** Colours come from
  `context.colors` (`context.darkColors` for chrome over the camera or a video),
  corner radii from `AppRadii`, font sizes and weights from `context.textTheme`
  or `AppType`, gaps and padding from `AppSpacing` — never `Color(0xFF…)`,
  `Colors.white`, `Colors.black`, `BorderRadius.circular(12)`, `fontSize: 14`,
  `FontWeight.w600`, `EdgeInsets.all(16)` or `SizedBox(height: 12)`. All four
  resolve from `packages/brand/brand.json`, so a literal is a widget that
  silently opts out of the theme every other widget follows. `bun run
brand:verify` fails the build on one. `Colors.transparent` is the only
  exception.
- Prefer a **named style** on `context.textTheme` to assembling one: it pairs a
  size with a weight, a line height and a colour that were designed together.
  `AppType` is for the two cases a named style cannot serve — a `copyWith` that
  changes only the weight, and chrome over video where the size is doing layout
  work.
- A `CustomPainter` has no `BuildContext`: take the colours as constructor
  fields (see `_Scene3DPainter`) and compare them in `shouldRepaint`.
