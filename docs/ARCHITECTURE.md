# Architecture

The desktop shell (`desktop/main.mjs`) owns native dialogs, a local SQLite database,
library scanning and filesystem authorization. A sandboxed preload exposes named
operations; the renderer never receives Node.js or raw IPC access. BrowserWindow
uses context isolation, no Node integration and a custom secure `r89://app/`
origin. Navigation, new windows, permissions and external application requests
are denied. Parsed user text is displayed as text, never injected HTML.

Format modules run through one detection registry inside a worker. Parsers build a
normalized structure-of-arrays board model with explicit unit conversion, side,
geometry, connectivity and diagnostics. Renderers and search operate on that model,
so additional importers do not require changes to the inspection UI. Real-file
coverage and inherited upstream coverage are tracked separately.

PDF.js renders locally and extracts positioned text. `schematic/matching.ts`
normalizes case/Unicode while keeping electrical punctuation significant. It does
not equate U1 with U10 or USB_D+ with USB_D-. Board selection drives PDF search;
recognized PDF references resolve to the current board. Ambiguous selections offer
choices. No connectivity is inferred from a PDF drawing.

SQLite stores workspaces keyed by board content hashes, authorized recent paths,
library metadata and an FTS5 page-text index. A modified PDF becomes stale based
on size/mtime. Indexing cooperates with user input and skips unreadable/password
protected documents. Exact matching is applied after FTS candidate selection.
Notes are saved via a serialized write queue; close waits for outstanding writes.

`src/workbench` integrates these concerns without coupling them to a particular
board format. Viewer UI state is separate from durable repair data. Dual board
views share the same model/selection and render opposite faces.

No Windows-specific path assumptions are used in application code. Electron Builder
has Windows, Linux and macOS targets, but only the Windows target has been exercised.
Distribution does not bundle Node development tools, private files or research
checkouts. The repository retains the MIT attribution of its upstream foundations.
