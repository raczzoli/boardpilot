# BoardPilot

An offline desktop workspace for electronics repair: boardviews, linked PDF
schematics, component and net search, connections, notes, and measurements.
Windows x64 is the primary validated platform. Linux x64 packages have passed
automated installation and desktop checks on Ubuntu 24.04 and 26.04 LTS (`.deb`)
and in a Fedora 45 container (`.rpm`); see [Linux installation and validation](docs/LINUX.md).
macOS 15+ previews for Apple Silicon and Intel have passed automated package
checks; see [macOS installation and validation](docs/MACOS.md) for their scope.

![BoardPilot showing the Glasgow board with U1 selected, component search results, and the pin inspector](docs/screenshots/board-overview.png)

## Download and run

| Platform | Architecture | Download | Install and run |
| --- | --- | --- | --- |
| Windows | Intel / AMD x64 | [Installer (.exe)](https://github.com/raczzoli/boardpilot/releases/download/v0.1.12/BoardPilot-0.1.12-x64.exe) · [ZIP](https://github.com/raczzoli/boardpilot/releases/download/v0.1.12/BoardPilot-0.1.12-x64.zip) | Run the installer, or extract the entire ZIP and run `BoardPilot.exe`. |
| Linux — Ubuntu 24.04 / 26.04 LTS | Intel / AMD x64 | [DEB package](docs/LINUX.md#download-and-install) | Install with `sudo apt install ./BoardPilot-*-linux-*.deb`, then open **BoardPilot**. |
| Linux — Fedora 45 | Intel / AMD x64 | [RPM package](docs/LINUX.md#download-and-install) | Install with `sudo dnf install ./BoardPilot-*-linux-*.rpm`, then open **BoardPilot**. |
| macOS 15+ | Apple Silicon (arm64) | [DMG preview](docs/MACOS.md#download-and-install) | Open the `arm64.dmg`, drag **BoardPilot** to **Applications**, then launch it. |
| macOS 15+ | Intel (x64) | [DMG preview](docs/MACOS.md#download-and-install) | Open the `x64.dmg`, drag **BoardPilot** to **Applications**, then launch it. |

All platform downloads are available from the [published release](https://github.com/raczzoli/boardpilot/releases/latest),
along with release notes and SHA-256 checksums. Download the package matching
your operating system and processor; a GitHub account is not required.

Windows installers are unsigned. macOS previews are ad-hoc signed and are not
Apple-notarized; see the [first-launch instructions](docs/MACOS.md#first-launch).
Intel macOS validation covers Canvas2D; accelerated rendering still needs a
check on a physical Mac. See [macOS validation scope](docs/MACOS.md#validation-scope).
The application works offline without an account. Downloading packages or
installing system and development dependencies requires internet access.

To run from source, install Node.js 24 LTS, then run `npm ci`,
`npm run setup:electron`, and `npm run desktop`. Build on the corresponding OS
with `npm run package:win`, `npm run package:linux`, or `npm run package:mac`.

The application, installer, documentation, and release notes are in English.

BoardPilot is the new name for R89 BoardView, starting with version 0.1.7.
The installation identity and existing profile are preserved: settings, notes,
saved keys, and PDF associations do not need to be transferred manually. On
Windows, the data directory remains `%APPDATA%\R89 BoardView`.

The app icon, a white B on black with an orange accent, is defined in
`src/app/brand-mark.svg`. `npm run icons` generates the PNG and the ICO frames
from 16 to 256 px. Packaging regenerates these assets automatically.

## Screenshots

Captured from the Windows desktop app using the redistributable
[Glasgow example board](fixtures/PROVENANCE.md). Click an image to view it at full size.

**Net connections.** Search for a net to highlight its connected pads and inspect
components, pins, and probe points. The lines show electrical connectivity.

[![The SDA net highlighted on the board, with connection guides and probe points in the inspector](docs/screenshots/net-connections.png)](docs/screenshots/net-connections.png)

**Repair notes and measurements.** Attach notes, voltage, resistance, and diode
readings to a component and save them locally. The record below uses demonstration data.

[![Repair notes and measurements for U1, including a locally saved example record](docs/screenshots/repair-notes.png)](docs/screenshots/repair-notes.png)

## Using BoardPilot

1. Use **Browse files**, **Open boardview or schematic**, or `Ctrl+O` (`Cmd+O` on
   macOS) to select a boardview and PDF together with `Ctrl`/`Shift` (`Cmd`/`Shift`
   on macOS). You can also open a single file
   or drag and drop files. For an ASC set, the desktop picker automatically adds
   companion files from the same folder without duplicates.
2. Use **Link PDF** or drag and drop a schematic to open it beside the board.
   Resize the divider with the mouse or arrow keys. The PDF has one compact
   toolbar: open **Search schematic** with the magnifying glass or `Ctrl+F`
   (`Cmd+F` on macOS) while the PDF is focused. **PDF options** contains
   **Change PDF**, linked navigation, and **Unlink PDF**.
3. Search for a component in the left panel or select a pin. The inspector shows
   pins, nets, and connections; the schematic automatically searches for the
   selected reference or net. Component navigation compares nearby pin labels,
   connected nets, and component values to prefer the circuit over a table,
   note, or block diagram. It waits for indexing to finish before choosing a
   destination; manual navigation takes precedence while it waits.
4. Click a recognized reference in the PDF to select its component or net on the
   board. Open **Search schematic → Schematic occurrences** when there are
   multiple matches. All occurrences remain available; unusual PDF layouts may
   still need a manual choice.
5. Open **Library → Add folder** to add a local library. Use **Part finder →
   Index schematics** to search for the same reference across your schematics.
6. **Notes & measurements** saves repair notes, voltage, resistance, and diode
   readings for the current selection. **Export notes** creates a portable JSON
   backup.

Only the selected side is visible by default (**Show only this side**). Press `G`
to toggle the opposite side; the preference is saved.

**Both sides** displays both faces at once. **Common nets** finds nets shared by
two or more components. The net inspector can follow connections through series
components and highlight the resulting path. Other tools include zoom, pan,
rotation, mirroring, a minimap, distance measurement, colored groups, isolation,
tables, CSV/JSON export, screenshots, and printable HTML reports.

The application starts with a full-width boardview. Opening a board does not
automatically reopen its saved PDF. Drop the schematic into the window or use
**Link PDF** for a split view; **Board + schematic** explicitly reopens an
associated schematic. You can select or drop both files together, or open the
PDF first. Associations created through the file picker survive application
restarts.

Clicking a pad or via automatically draws thin, continuous, translucent lines
to points on the same net, including points on the opposite side. Line width
stays constant while zooming. For **GND**, connected points are colored without
connection lines. Disable automatic lines in **Layers & display → Connections on
pad click**. Press `Esc` to clear the selection. These lines show electrical
connectivity, not physical copper routing.

Pins can be selected across the entire pad surface, with a four-pixel tolerance
outside the pad that stays constant while zooming. This includes rotated pad
corners. For nearby pins, selection follows the pad under the cursor or the
nearest outline.

Selecting a component emphasizes its outline and label while preserving pin
colors. Compact component bounds are calculated from pad geometry and rotation;
the original geometry remains in the model. Ordinary vias appear gradually as
you zoom in and remain translucent. A selected via stays visible; selecting GND
does not enlarge every via.

Common shortcuts: `Ctrl+O` to open files, `Ctrl+F` to search the board, `M` to
measure, and `Esc` to close a dialog or clear a selection. The complete list is
available in **Help & shortcuts**. Use `Cmd` instead of `Ctrl` on macOS.

PDF pages scroll continuously in a vertical stack. Each page keeps its native
orientation, including documents with mixed landscape and portrait pages. The
page number follows the visible area; you can jump to a page or a search match.
Manual rotation is added to the native rotation and resets when another PDF is
opened. Pages render on demand with a bounded cache.

## Local data and privacy

Schematics and boardviews are read without modifying the original files.
Settings stay local. PDF associations, notes, the library, and the text index
are stored in SQLite in the application's Electron `userData` directory. There
is no telemetry or file upload. The renderer is sandboxed, and file access goes
through restricted desktop operations.

A board's identity uses a SHA-256 hash of its content, so renaming an individual
file does not lose its notes. Importing notes for a different board is rejected.
Export notes before moving to another computer. A moved PDF must be linked
again. For a complete backup, copy the `userData` directory while the application
is closed.

## Compatibility and release status

Version 0.1.11 is a working product undergoing validation. **Full parity with
FlexBV Pro and production readiness have not been established.** Detailed
results and limitations are recorded in [docs/VALIDATION.md](docs/VALIDATION.md).
The functional reference is **FlexBV Pro 5**. The original importer matrix is in
[FORMAT_MATRIX.md](FORMAT_MATRIX.md); additional importers are documented in the
validation notes.

ASUS FZ and XZZ PCB files using published keys open automatically. For other
FZ/XZZ keys and for CAE, enter a key in **Settings → Decryption keys**; a manually
entered key takes precedence. Protected PDFs prompt for a password. A library
schematic unlocked manually can then enter the local text index; its password
is not stored in the database.

Scanned PDFs without a text layer can be viewed, but automatic navigation
requires OCR text. A file extension does not guarantee support for every
variant of that format.

## Validation

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:desktop
```

Optional checks against your own local library:

```powershell
npm run test:corpus -- "C:\path\to\schematics"
$env:R89_CORPUS = 'C:\path\to\schematics'
npm run test:desktop
```

Tests run without `R89_CORPUS` use licensed public fixtures. Private libraries,
local reports, and user key files are excluded through `.gitignore`.

## Origins and licenses

The engine is based on BoardLoupe (MIT); selected additional importers come from
TRACE Boardviewer (MIT). The desktop shell, SQLite storage, library, PDF
integration, and repair workspace are developed in this project. FlexBV is a
functional reference, not a code dependency.

See [docs/UPSTREAM.md](docs/UPSTREAM.md), [LICENSE](LICENSE), and
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Private schematics, proprietary
reference executables, and private manufacturer decryption keys are not
included.
