# Mobile presentation reuse

The Flutter collector reuses presentation components from Stera App under Apache-2.0. The upstream revision is `8044ad672dbf03cd6db8690f260c145b9acd51ea`. The Apache license, original attribution notice and any upstream file headers accompany the reused components. [License](../third_party/mobile-ui/LICENSE) and [notice](../third_party/mobile-ui/NOTICE).

- `apps/mobile/lib/src/core/theme` and `apps/mobile/lib/src/core/common/widgets` contain the shared typography, colors, spacing, buttons, headers, lists and dialogs.
- Feature screens under `apps/mobile/lib/src/modules` compose these widgets with StateAction view state. Keep camera, upload, authentication and session behavior in the feature or native layer. Shared widgets receive values and callbacks from their callers.
- Geist, Geist Mono, EB Garamond, Handjet and JetBrains Mono ship with their SIL Open Font License 1.1 notices. [Bundled font notices](../apps/mobile/assets/fonts/OFL.txt).
- Solar Icons 0.1.0 uses BSD-3-Clause. Cupertino Icons 1.0.9 uses MIT. Both come from their declared Flutter dependencies with package license notices. The Google authentication glyph is used only for Google sign-in. Launcher marks and the application name are StateAction assets.

The original source import is recorded in the SA-10 validation receipts. Those receipts and historical capture fixtures retain original names and paths to preserve their provenance. The host emulator may also have pre-provisioned AVDs named `stera_ar_api33` or `stera_ar_api35`. Those names address installed test devices on this workstation.

Historical source names remain in early capture-validation receipts, frozen synthetic recording and processing fixtures, and the processing reader for that recorded JPEG wire profile. The original checkout ignore entry prevents local files from being added again. Historical references in the emulator investigation and release audit explain past work and do not describe the collector's dependencies.
