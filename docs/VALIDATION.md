# Validation and release scope

Validation date: 2026-12-12. Current version: 0.1.12. Accepted functional reference: FlexBV Pro 5.

## 0.1.12: component navigation and a compact PDF workspace

- Selecting a pin preserves the normal colors of unrelated components and
  pads. Explicit isolation and hide-other-nets controls remain available.
- The PDF pane uses one compact toolbar. Search opens from its magnifying glass
  or Ctrl/Cmd+F while the PDF is focused; file and linking actions are in
  **PDF options**. Search and options float over the document.
- Automatic component navigation compares the local text layout, pin labels,
  connected nets, and component values. It favors the drawn circuit over tables,
  notes, and block diagrams. A selected pin's net can distinguish IC units.
  Occurrences remain in document order and are all accessible manually.
- Component navigation waits for indexing to finish. Manual page changes,
  document interaction, and new searches take precedence over a delayed jump.
- All 353 unit/format tests passed; four external-fixture checks were skipped.
  TypeScript, ESLint, the production build, and Windows packaging passed.
- Nineteen desktop checks passed against the packaged Windows executable,
  covering both board renderers, PDF navigation, indexing delays, file opening,
  and profile retention across an upgrade. Eight checks for macOS or private
  fixtures were skipped. The file-picker check waits for a new PDF instance
  when the same files are reopened; it also passed five repeated local runs.
- All 348 packaged build, desktop, and license files match the local sources.
  Attribution notices match, no private files or test fixtures are included,
  and the Windows ZIP passed its CRC check.
- A separate local check on the 131-page Apple 820-01041-A schematic selected
  the circuit pages for U7000 (68), U9500 (92), and U7100 (69), with no renderer
  errors. U7000 also occurs in the component table on page 3 and the block
  diagram on page 51; both remain manually accessible.
- [Windows CI](https://github.com/raczzoli/boardpilot/actions/runs/48959581842)
  passed 18 desktop checks and packaging. Its nine skipped checks require
  private fixtures, macOS, or the previous Windows executable.
- The [Linux workflow](https://github.com/raczzoli/boardpilot/actions/runs/48959581757)
  passed installation, 18 desktop checks, launcher validation, and removal on
  each of Ubuntu 24.04, Ubuntu 26.04, and Fedora 45. Nine desktop checks per
  target were skipped. Both packages retain Chromium's sandbox.
- The [macOS workflow](https://github.com/raczzoli/boardpilot/actions/runs/48959581734)
  passed 20 installed-app checks on Apple Silicon and 18 on Intel. Seven private
  or previous-Windows checks per architecture were skipped; the Intel VM also
  excludes two WebGL2 cases. DMG installation, architecture inspection, and
  code-signature verification passed on both architectures.
- All platform workflows validated source commit `fc940fb` and passed 353
  unit/format tests, TypeScript, and ESLint. Downloaded Linux and macOS packages
  matched their workflow checksums. The release includes six packages, one
  combined SHA-256 file, and separate Linux/macOS checksum files.

Ranking uses text and layout clues, not a complete reconstruction of the circuit.
Unusual layouts can still need a manual occurrence choice. Scanned schematics
require a searchable OCR text layer for automatic linking.

Packages and platform validation results are published with
[BoardPilot 0.1.12](https://github.com/raczzoli/boardpilot/releases/tag/v0.1.12).

## macOS previews: December 11, 2026

- Separate DMG previews target macOS 15 or later on Apple Silicon and Intel.
  The [macOS workflow](https://github.com/raczzoli/boardpilot/actions/runs/48857277118)
  built source commit `ee08abc`, mounted each image, copied the application into
  an isolated installation folder, and verified its architecture and code signature.
  Both downloaded DMGs matched their accompanying SHA-256 checksums.
- Apple Silicon passed 18 desktop checks with WebGL2 and Canvas2D. Intel passed
  16 with Canvas2D; its hosted VM cannot initialize Metal or SwiftShader/Vulkan,
  so two WebGL2 cases were excluded. Seven private-fixture or previous-Windows
  checks per architecture were skipped. Intel hardware acceleration needs a
  physical Mac check.
- Each architecture passed TypeScript, ESLint, and 341 unit/format tests; four
  external-fixture unit checks were skipped. Installed-app tests cover board
  imports, pin selection, connections, PDFs, native opening and editing shortcuts,
  clean shutdown, and persisted repair notes and linked files across restart.
- The same source also passed [Windows validation](https://github.com/raczzoli/boardpilot/actions/runs/48857277129)
  and [installation and desktop checks on Ubuntu 24.04, Ubuntu 26.04, and Fedora 45](https://github.com/raczzoli/boardpilot/actions/runs/48857277049).
- The macOS application menu is in English and enables native Command-key editing.
  Dialog focus and Escape handling are installed before the first paint. Closing
  the application during initial navigation no longer opens a startup-error dialog.
- These previews use ad-hoc signatures with the hardened runtime and Electron's
  required entitlements. They do not have an Apple Developer ID signature or
  notarization. Finder installation and Gatekeeper's first-launch experience
  require manual validation. See [MACOS.md](MACOS.md) for downloads and instructions.

## Linux x64 packages: December 11, 2026

- Native DEB packages target Ubuntu 24.04 and 26.04 LTS; native RPM packages
  target Fedora 45. Package dependencies, icons, desktop launchers, and Ubuntu's
  application-specific AppArmor profile are included.
- The [Linux workflow](https://github.com/raczzoli/boardpilot/actions/runs/48848098451)
  passed 341 unit/format tests and all 16 applicable desktop tests on each target.
  Four external-fixture unit checks and seven private-corpus or previous-Windows
  desktop checks per target were skipped.
- The installed applications were tested with Chromium's sandbox enabled.
  Xvfb and software WebGL exercise both WebGL2 and Canvas2D; these test settings
  are not applied to the installed application's launcher. Repair notes,
  measurements, and linked PDFs survive a restart.
- Installation, launcher validation, and removal succeeded on both Ubuntu
  runners and in the Fedora 45 container. The downloaded packages matched
  their SHA-256 checksums. Windows CI also passed.
- Fedora testing uses a container on an Ubuntu host. Native Fedora kernel and
  SELinux behavior, GNOME/KDE integration, Wayland, and physical GPU drivers
  still require desktop validation. See [LINUX.md](LINUX.md) for downloads,
  installation commands, build instructions, and the complete validation scope.

## 0.1.11: English product language

- The README and public release notes are in English. Repository instructions
  establish English as the language for product UI, documentation, and releases.
- Electron explicitly uses `en-US`. Application counts and repair-note timestamps
  use English formatting, and the Windows installer and uninstaller include
  English as their only installation language.
- Source inspection covered 119 application files and 10,791 string/text nodes;
  no Romanian product text was found. Fourteen screens and dialogs were inspected
  in the packaged executable, including settings, help, library, reports, repair
  notes, and invalid-file errors.
- A packaged launch with `--lang=ro-RO` retained an English application and
  renderer locale. A separate Romanian formatting override confirmed English
  board counts and repair-note timestamps. No renderer errors occurred.
- TypeScript, ESLint, the production build, and Windows packaging passed.
  All 341 unit/format tests and 17 packaged desktop checks passed; four unit
  checks and six desktop checks requiring external fixtures or private files
  were skipped. The desktop suite includes profile retention across an upgrade.

Release files are in `release/0.1.11/`, named `BoardPilot-0.1.11-x64.exe` and
`BoardPilot-0.1.11-x64.zip`, with checksums in `SHA256SUMS.txt`.

## 0.1.10: automatic XZZ opening

- XZZ PCB files using the published DES key open automatically, including
  XOR-masked files. Explicit session keys take precedence; other key variants
  retain manual entry and automatic retry. Defaults do not enter the keystore.
- Component headers are checked before decrypted offsets are used. Complete
  plaintext components can also open, partial DES blocks are reported as damaged,
  and pin blocks cannot seek beyond their component's declared boundary.
- The reported `X580GD R2.0.pcb` imports without a user key: 2,629 parts, 11,602
  pins and 2,809 nets. XZZ component sides remain undecoded, as documented in the
  format matrix; this change does not add top/bottom separation.
- TypeScript, ESLint and the production build passed. All 136 targeted parser,
  cipher, keystore, differential and fuzz checks passed, including nine XZZ cases
  using fixed ciphertext generated independently by Node/OpenSSL.
- Nine desktop checks passed against the final packaged executable, including
  both reported Desktop files with fresh profiles, standard FZ/XZZ and PDF pairs
  across restart, custom-key retries, and retention of an earlier release's notes
  and preferences. The X580GD board was also visually checked after opening.
  No unhandled renderer errors occurred.
- All 96 packaged desktop/dist code and image files and the attribution notices
  match the built files. No private boards, PDFs, databases, user keys or test
  fixtures are included; SHA-256 checksums accompany the release artifacts.

Release files are in `release/0.1.10/`, named `BoardPilot-0.1.10-x64.exe` and
`BoardPilot-0.1.10-x64.zip`, with checksums in `SHA256SUMS.txt`.

## 0.1.9: automatic ASUS FZ opening

- ASUS FZ files using the published default key open without asking the user to
  supply it. An explicit session key takes precedence; CAE/XZZ keys remain separate.
  The default is built into the parser and is never added to the user's keystore.
- A failed default-key probe still offers manual key entry and acknowledges that
  the file may be damaged. Decrypted data must pass the existing container and
  board-record parsing before a board is accepted.
- A fixed, original two-part/four-pin encrypted fixture exercises automatic
  opening independently of the production key constant. Tests cover connectivity,
  geometry, explicit-key precedence, format separation and truncated data.
- TypeScript, ESLint, the production build and all 127 targeted parser, cipher,
  keystore, differential and fuzz checks passed.
- The local corpus now imports 41/41 boardviews without user keys, including the
  three ASUS FZ files previously blocked by the key prompt. The reported Desktop
  file `DABKXBMBAD0.fz` also parses: 5,212 parts, 15,118 pins and 2,115 nets.
- Six desktop checks passed against the final packaged executable, including
  automatic opening of that Desktop file with a fresh profile, a standard FZ/PDF
  pair across restart, manual-key retry and retention of an earlier release's
  preferences, notes and linked schematic. No unhandled renderer errors occurred.
- All 96 packaged desktop/dist code and image files match the built files;
  attribution notices match and no private boards, PDFs, databases, user keys or
  test fixtures are included. Release SHA-256 checksums accompany the installer.

Release files are in `release/0.1.9/`, named `BoardPilot-0.1.9-x64.exe` and
`BoardPilot-0.1.9-x64.zip`, with checksums in `SHA256SUMS.txt`.

## 0.1.8: approved B icon

- The approved mark is a single white B on a black rounded square with one small
  orange upper-left accent. Its vector implementation supplies the app UI,
  favicon, reports, 512px PNG and all ten native Windows ICO sizes.
- The approved concept is retained in `assets/branding/boardpilot-icon-reference.png`.
  The executable, installer and uninstaller use the same mark. Application
  behavior, installation identity and profile storage are unchanged from 0.1.7.
- TypeScript, ESLint and the production build passed. The packaged executable
  passed the upgrade check with an isolated profile, retaining preferences,
  recent files, repair notes, measurements and the linked schematic.
- Native Windows extraction confirmed that the application and installer icons
  match the approved 32px ICO frame pixel for pixel. Product metadata identifies
  BoardPilot 0.1.8. All 97 packaged desktop/dist files match the built source and
  assets; the archive contains no private boards, PDFs, databases or key files.

Release files are in `release/0.1.8/`, named `BoardPilot-0.1.8-x64.exe` and
`BoardPilot-0.1.8-x64.zip`, with checksums in `SHA256SUMS.txt`.

## 0.1.7: BoardPilot name and icon

- Application/window names, welcome screen, toolbar, help, exports and generated
  reports use BoardPilot. R89 Repairs remains the publisher; upstream attribution
  and existing file schemas are preserved.
- A new vector navigation/circuit mark supplies the UI, favicon and report logo,
  a 512px PNG, and a Windows ICO with 16/20/24/32/40/48/64/96/128/256px frames.
  The executable, installer and uninstaller use the new icon.
- The installer keeps `ro.r89.boardview` as its identity, so its upgrade GUID is
  stable. The app explicitly retains the `R89 BoardView` profile directory and
  existing storage keys, including SQLite records and saved PDF associations.
- Global keyboard shortcuts are registered before the first paint, closing a
  startup timing gap where a fast Ctrl+O could arrive before its handler existed.
- TypeScript, ESLint and the production build passed. Six desktop checks passed:
  both board renderers, three native-file-picker scenarios, and an upgrade from
  the actual 0.1.6 executable using an isolated profile. The upgrade retains
  display preferences, recent files, repair notes, voltage measurements and the
  linked PDF. Generated report branding is checked as part of the same flow.
- All six checks also passed against the final packaged Windows executable,
  with no unhandled renderer errors. A separate fresh-profile launch created
  its storage successfully. Native Windows extraction confirmed identical new
  icons in the app and installer; their product metadata identifies BoardPilot.
  The archive matches the built source/assets and contains no private board,
  PDF, database or key files. Installation/upgrade on a clean Windows machine
  remains outside this local validation; the profile upgrade was tested using
  the two actual packaged app versions.

Release files are in `release/0.1.7/`, named `BoardPilot-0.1.7-x64.exe` and
`BoardPilot-0.1.7-x64.zip`, with checksums in `SHA256SUMS.txt`.

## 0.1.6: boardview and PDF selection from Browse

- The native Browse / toolbar / Ctrl+O picker defaults to a combined boardview,
  PDF and archive filter and enables multiple selection. Selecting a board and
  a schematic uses the same opening flow as drag and drop, in either file order.
- Board-only opening remains full-width; PDF-only opening works with or without
  an existing board. Native paths and the saved PDF association survive restart.
- ASC companions are still loaded automatically and explicit selections are
  deduplicated, preserving the board identity across partial/full set selection.
- A failed or cancelled board load does not associate the new PDF with an older
  board. An encrypted board retains its selected schematic for retry after the
  user supplies a key.
- TypeScript, ESLint and the production build passed. Five desktop checks passed:
  the two existing WebGL2/Canvas2D display and drop regressions, plus three native
  picker checks covering dialog options, both pair orders, cancel, PDF-only,
  board-only, restart/association restoration, ASC sets and encrypted-pair retry.
- The same five checks passed against the packaged Windows executable, with no
  unhandled renderer errors. Dialog automation substitutes the selected paths
  and verifies the actual native-dialog options supplied by the app.

Release files are in `release/0.1.6/`, with checksums in `SHA256SUMS.txt`.

## 0.1.5: single-side default

- Application preferences and initial renderer options hide the opposite side
  by default. The toolbar's single-side toggle starts active.
- A one-time migration changes the old saved ghosted default to hidden. Other
  preferences remain intact, and later explicit visibility choices stay saved.
- TypeScript, ESLint and the production build passed. An isolated desktop smoke
  check verified a fresh profile, a legacy ghosted profile, the actual toolbar
  state on a loaded Glasgow board, and persistence after toggling and reloading.
- The packaged Windows executable also passed the fresh-profile, migration and
  toolbar-state smoke check, with no renderer errors.

Release files are in `release/0.1.5/`, with checksums in `SHA256SUMS.txt`.

## 0.1.4: full pad click targets

- Pin picking uses the complete pad footprint and a four-CSS-pixel tolerance
  beyond its edge. Previously an additional centre-distance check restricted
  even large pads to a target of approximately 4.75 pixels around their centre.
- Minimum on-screen pad dimensions participate in picking when zoomed out.
  The spatial index now includes all rotated rectangular pad corners; it also
  serves Canvas2D viewport culling.
- Regression coverage includes all five pad shape types, elongated and diagonal
  pads, camera rotation/mirroring, zoom-dependent geometry, dense BGA neighbours,
  drill centres, component selection in clear gaps and front/back preference.
- Desktop tests click real Glasgow pads forty CSS pixels from their centres,
  then verify the selected net and connection guides. Both renderers also test
  diagonal corners and the edges of adjacent BGA pads.

327 unit/format tests passed, with 4 unavailable upstream fixture tests skipped.
TypeScript, ESLint and the production build passed. The four connection/display
desktop checks passed against both the source build and the packaged Windows
executable, covering WebGL2 and Canvas2D. PDF validation from 0.1.3 remains the
baseline for the unchanged PDF viewer.

Release files are in `release/0.1.4/`, with checksums in `SHA256SUMS.txt`.

## 0.1.3: PDF orientation and continuous scrolling

- The PDF viewer preserves each page's native rotation and dimensions. Manual
  rotation is an additional offset and resets for a new document.
- Pages form a continuous vertical document. PDF.js prioritizes visible pages,
  pre-renders nearby pages and evicts old canvases. Canvas size is capped at
  16 million pixels and 8,192 pixels per dimension.
- Search results and board references remain linked through the text layer.
  Explicit navigation is separate from scroll position updates, so manual
  scrolling and reopening the pane do not replay a previous search.
- Selecting the same board reference again returns to its schematic occurrence
  without adding a duplicate board-history entry.
- The original mixed-orientation fixture covers 0/90/180/270-degree rotations,
  inherited rotation, portrait and landscape pages, upright corner markers,
  text/canvas alignment, tagged text, existing stamp annotations, distant matches
  and a bounded render cache.
- Local Dell E5440 / LA-9832P (66 pages) and E6410 / LA-5471P (57 pages) both
  contain native 90-degree pages. Their orientation and navigation to the last
  page have been checked. The E5440's last page instead uses native 0 degrees.

317 unit/format tests passed, with 4 unavailable upstream fixture tests skipped.
TypeScript, ESLint and the production build passed. All 14 desktop checks passed
against both the source build and the packaged Windows executable, including the
131-page Apple pair, local PDF indexing, password retry, session restoration and
both board renderers. Hidden test windows use offscreen frames so PDF.js rendering
continues during desktop automation.

Release files are in `release/0.1.3/`, with checksums in `SHA256SUMS.txt`.

## 0.1.2: display and document opening

- Continuous, translucent connection guides; ground nets never produce guides
  in either automatic or manual mode. Ground selection recolours connected pads
  and visible vias without enlarging all of them.
- Component selection uses an accent outline and label; BGA pad colours and
  sizes remain unchanged. Net/pin selection still shows electrical connectivity.
- Ordinary vias fade in between 2 and 6 CSS pixels of projected diameter and
  remain translucent. Hidden vias do not intercept clicks. Focal vias and
  highlighted non-ground connections remain visible at overview scale.
- Compact component contours account for rotated pads and remove excess margins.
  The source geometry remains intact; mechanical contours keep their dimensions.
  Genuine overlaps in pad geometry or across board sides can still exist.
- Startup and board-only opening use the full board area. Dropping/opening a PDF
  enables the split; closing it removes the split. Saved associations reopen only
  on explicit request. Both-file drops and PDF-first opening are supported.

317 unit/format tests passed, with 4 unavailable upstream fixture tests skipped.
Scene construction was checked on all 38 unlocked local boardviews, with no
non-finite contour coordinates (largest measured construction time: 50 ms).
Visual inspection included Lenovo NM-A901 with 41,016 vias and its U95 BGA.
At overview scale its ordinary vias were suppressed and component pads remained
readable. Desktop checks cover renderer pixel output at different via scales,
hidden-via picking, BGA colours, ground selection, document drops and saved links.
Seven desktop checks passed against the packaged Windows application, including
the Apple 820-01041-A / 131-page schematic pair, bidirectional navigation, saved
notes and explicit restoration of its PDF after restart. TypeScript, ESLint and
the production build passed. Ground-via picking is included in the renderer checks.

Release files are in `release/0.1.2/`, with checksums in `SHA256SUMS.txt`.
The 0.1.1/0.1.0 results below are retained as historical validation records.

## 0.1.1: automatic point connections

Clicking a pad or via draws a fan to the other pads/vias on the same electrical
net, across both sides. Guides are dashed, translucent and 0.8 CSS pixels wide
at any zoom. They are enabled by default, including for existing profiles;
the Layers & display toggle persists the user's preference. No-connect pins
are excluded. Large nets use the linear fan algorithm without the quadratic
tree algorithm's 4,000-point cutoff.

Focused validation: 32 unit tests passed (connections, network links, model and
style); TypeScript, ESLint and the production build passed. Two desktop tests
passed against the packaged executable, exercising actual mouse clicks in
WebGL2 and Canvas2D, all connection endpoints, same-net anchor changes, via
selection, opt-out/re-enable and clearing selection. The WebGL check reads back
the uploaded geometry, width and transparency. The corpus/PDF results below
are the 0.1.0 baseline; that full suite was not repeated for this display change.

The 0.1.1 executable and unsigned installer/ZIP are in `release/0.1.1/`;
their SHA-256 checksums are in that directory's `SHA256SUMS.txt`.

## Real local repair library

The private corpus is read from the user's folder; it is not redistributed.
`npm run test:corpus -- <folder>` regenerates `.local/corpus-report.json`.

| Check | Result |
|---|---|
| Logical boardviews (ASC sets counted once; macOS forks excluded) | 41 |
| Successfully imported (0.1.9 rerun) | 41 |
| Encrypted FZ files requiring a user key (0.1.9 rerun) | 0 |
| Searchable PDF documents indexed locally | 24 / 25 |
| Password-protected PDF skipped by unattended indexer | 1 |
| Paired board/PDF used for navigation testing | Apple 820-01041-A, 131-page schematic |

The Asus FX506IH and two X541NA files now open automatically using the published
ASUS FZ key. The protected PDF is Acer LA-F991P. No password recovery or
proprietary-key extraction was performed. Successfully importing a board is not a pixel-by-pixel geometry audit;
inspect the per-file diagnostics for format-specific limitations.

## Implemented and exercised

- Real parsers, WebGL2 rendering with Canvas2D fallback, spatial picking, both sides,
  component/pin/net search, connected-part inspection, isolation, highlighting,
  ratsnest, measurement, minimap and supported routed traces.
- Resizable PDF split, selectable text, exact reference/net matching, navigation in
  both directions, multiple occurrences, zoom, rotation and password prompt.
- Native library folder scanning, cancellation, persistent search index, recent
  files and exact part/net search across locally indexed PDF pages.
- SQLite workspace persistence, PDF association, repair notes and measurements,
  positioned canvas annotations, note import/export, undo deletion and common-net intersection.
- Network expansion with depth/resistance limits, optional shunts/diodes and
  minimum-spanning-tree or fan connections; separate aligned board photographs per side.
- Native sandboxed Electron shell, restricted IPC, blocked application network
  access, file size limits and worker-based board parsing.

The automated desktop suite exercises a licensed Glasgow design, the Apple pair,
PDF library indexing, notes, undo deletion, application restart and basic renderer
isolation. Unit tests cover parser contracts, electrical identity, model/search,
geometry, net tracing and PDF matching. Additional platform and sustained bench
testing are required before claiming a stable production release.

## Additional format families researched and integrated

| Family | Available geometry | Validation / limit |
|---|---|---|
| EAGLE XML | Components, pads, nets, outline | Synthetic cases; binary EAGLE not supported |
| Altium ASCII / binary PcbDoc | Components, pads, nets, board outline | ASCII geometry tested here; binary reader inherited, needs real PcbDoc corpus |
| EasyEDA Standard | Components, pads, nets, outline | Synthetic JSON variants |
| EasyEDA Pro | Project footprints, components, pads, nets, outline | Project ZIP test; a bare EPCB lacks its footprint libraries |
| IPC-2581 | Placement, pads, nets, outline | Synthetic B/C-style data; selected geometry subset |
| IPC-D-356 | Pins, connectivity, side/units | Synthetic metric/inch variants; bodies may be derived |
| ODB++ | Components, pads, nets, profile | Synthetic ZIP/TGZ projects; no real corpus file |
| HyperLynx | Components, pads, nets, outline | Synthetic metric/inch records |

These are eight additional parser families, not a claim that every file from the
corresponding CAD application is supported. Importers expose omitted/estimated
geometry through File info diagnostics. Copper fills and routing are not brought
across by the additional TRACE adapter.

## Remaining release gates / limits

- Further proprietary variants and real-file validation of the additional CAD
  importers; PADS ASCII is not yet a dedicated importer.
- Repair measurements are stored as positioned notes; a separate multi-job/customer
  history interface and import of proprietary OBData files are not implemented.
- Photo alignment is manual using position, scale, rotation and mirroring.
- Integrated OCR for image-only PDFs and robust joining of reference labels split
  into independent PDF glyph runs.
- Signed Windows installer and release provenance; macOS/Linux builds and testing.
- Longer repair-bench sessions, malformed-file fuzzing, accessibility review and
  deployment/upgrade validation on clean Windows machines.

The functional reference was confirmed by the user as FlexBV Pro 5. The comparison
uses [its official manual](https://pldaniels.com/flexbv5/manual/flexbv-manual.html).
Version 6's internal copper/pour engine, guide builder and package format are outside
this accepted baseline. This release does not claim exact parity with every Pro 5
setting, auxiliary feature, proprietary format variant or file.

0.1.0 baseline checks: 300 unit/format tests passed, 4 upstream private-fixture
tests skipped. TypeScript and ESLint checks passed. All **7 desktop tests passed
against the packaged Windows executable**, including the real local PDF library,
application restart, board photographs, network links and password retry/indexing.
The ZIP passed its CRC integrity check. Package inspection found no private corpus,
research checkout, tests or development dependencies in the application archive.

Windows release artifacts (not code-signed):

| Artifact | Size | SHA-256 |
|---|---:|---|
| R89-BoardView-0.1.0-x64.exe (NSIS installer) | 123,844,582 bytes | `6aa28a0cc2821d60457158fae4b297e4cc082f525231c5b94e04491813f15874` |
| R89-BoardView-0.1.0-x64.zip | 156,879,357 bytes | `e38abac42f581153d1df601634b33121b2a407bbab63fc5a099293271cad5d50` |

The original 0.1.0 validation left the three encrypted FZ files and protected PDF
for user key/password entry. Version 0.1.9 opens those FZ files automatically;
the PDF still requires its password in the application.

## Dependency checks

Dependency versions are locked in `package-lock.json`; runtime notices are bundled.
The `tar` build dependency is pinned to 8.1.7 to remove the high-severity audit
finding present in the original build dependency tree. Known moderate findings in
the remaining development-tool dependency chain must be reviewed before public
release. `npm audit --omit=dev` checks shipped JavaScript dependencies separately;
the bundled archive WASM and Electron/Chromium require their own maintenance review.
