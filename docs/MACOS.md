# macOS packages

BoardPilot builds separate DMG previews for Apple Silicon (`arm64`) and Intel
(`x64`). They target macOS 15 or later. Each DMG contains the application and an
**Applications** shortcut; Node.js is not required to run the packaged app.

## Download and install

Download the disk image matching your Mac from
[BoardPilot 0.1.12](https://github.com/raczzoli/boardpilot/releases/tag/v0.1.12):

| Mac | Download | Checksum |
| --- | --- | --- |
| Apple Silicon | [ARM64 DMG](https://github.com/raczzoli/boardpilot/releases/download/v0.1.12/BoardPilot-0.1.12-macos-arm64.dmg) | [SHA-256](https://github.com/raczzoli/boardpilot/releases/download/v0.1.12/SHA256SUMS-macos-arm64.txt) |
| Intel | [x64 DMG](https://github.com/raczzoli/boardpilot/releases/download/v0.1.12/BoardPilot-0.1.12-macos-x64.dmg) | [SHA-256](https://github.com/raczzoli/boardpilot/releases/download/v0.1.12/SHA256SUMS-macos-x64.txt) |

No GitHub sign-in is required. Save the checksum file beside the DMG. Check it
with `shasum -a 256 --check SHA256SUMS-macos-arm64.txt` or
`shasum -a 256 --check SHA256SUMS-macos-x64.txt`. The checksums confirm that the
DMG matches the accompanying checksum file; they do not establish developer identity.

Open the DMG, drag **BoardPilot** to **Applications**, and eject the mounted image.
Launch **BoardPilot** from **Applications**. Use **About This Mac** to check whether
your Mac has an Apple chip or an Intel processor.

## First launch

These preview builds use ad-hoc code signatures. They are not signed with an
Apple Developer ID certificate or notarized by Apple, so Gatekeeper can block
the first launch. Automated package tests do not validate approval by Gatekeeper.

If you trust the downloaded build, attempt to open it, then use **System Settings
> Privacy & Security > Open Anyway** and confirm the application-specific
exception. See [Apple's instructions for opening a blocked app](https://support.apple.com/guide/mac-help/open-an-app-by-overriding-security-settings-mh40617/mac).

The application menu and interface are in English. Use `Cmd+O` to open a boardview
or schematic and the standard `Cmd+C`, `Cmd+V`, and `Cmd+Z` editing shortcuts.
Closing the last BoardPilot window quits the app.

## Local data and removal

Settings, notes, PDF associations, and the library remain in
`~/Library/Application Support/R89 BoardView`, preserving the existing profile
identity. Original boardviews and schematics are not modified.

Quit BoardPilot before replacing or removing **BoardPilot.app** in **Applications**.
Removing the app preserves the profile and repair records. Back up the profile
while BoardPilot is closed.

## Build from source

On macOS 15 or later, install Node.js 24 LTS and run:

```bash
npm ci
npm run setup:electron
npm run package:mac
```

This builds for the host architecture and writes the DMG to `release/`. Use
`npm run package:mac -- --arm64` or `npm run package:mac -- --x64` to specify the
architecture explicitly. The workflow builds and tests each on a matching runner.

The configuration enables the hardened runtime with Electron's JIT entitlements
and the library-validation exception needed by ad-hoc builds. See the
[electron-builder signing documentation](https://www.electron.build/v26/docs/features/code-signing/code-signing-mac/).
Distribution with verified developer identity requires a Developer ID certificate
and notarization credentials, plus updating `mac.identity` and `mac.notarize` in
`electron-builder.yml`.

## Validation scope

Version 0.1.12 was validated on December 12, 2026 from source commit `fc940fb` in
[workflow run 48959581734](https://github.com/raczzoli/boardpilot/actions/runs/48959581734):

| macOS 15 runner | Desktop checks passed | Rendering coverage | Checks not run |
| --- | --- | --- | --- |
| Apple Silicon | 20 | WebGL2 and Canvas2D | 7 private-fixture / previous-Windows checks |
| Intel | 18 | Canvas2D | The same 7 checks, plus 2 WebGL2 cases excluded on this VM |

Both architectures passed TypeScript, ESLint, 353 unit/format tests, DMG mounting,
application copying, architecture inspection, and code-signature verification.
Four unit checks requiring external fixtures were skipped on each runner.

The [macOS workflow](../.github/workflows/macos.yml) builds on macOS 15 runners
for both architectures. It mounts each DMG, copies the app into an isolated
installation folder, verifies its architecture and code-signature integrity, and
runs the desktop suite against that installed copy with Chromium's sandbox enabled.
Apple Silicon checks cover WebGL2 and Canvas2D. The Intel runner cannot initialize
Metal or SwiftShader/Vulkan, so its two WebGL2-specific checks are excluded.
The remaining desktop checks exercise Canvas2D and application features. Intel
hardware acceleration still needs validation on a physical Mac. The installed
application continues to select its renderer automatically on both architectures.

The suite covers real board imports, pin selection, connection guides, PDFs,
native opening and editing shortcuts, clean shutdown, and repair-note and linked-file
persistence across restart. Private-corpus tests and the previous Windows release
upgrade check are skipped. Finder drag-and-drop installation and Gatekeeper's
first-launch experience still require testing on a physical Mac.
