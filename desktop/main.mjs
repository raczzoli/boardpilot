import { app, BrowserWindow, dialog, ipcMain, protocol, session, Menu } from 'electron';
import { readFile, readdir, realpath, stat, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const assets = path.resolve(here, '../dist');
const MAX_FILE = 512 * 1024 * 1024;
const boardExtensions = new Set(['.brd', '.bv', '.bdv', '.bvr', '.bvr3', '.fz', '.cae', '.cad', '.gcd', '.gencad', '.asc', '.tvw', '.pcb', '.kicad_pcb', '.cst', '.neu', '.fat', '.fatf', '.far', '.faz', '.a3p', '.f2b', '.nbv', '.pcbdoc', '.json', '.xml', '.ipc', '.ipc356', '.ipc2581', '.356', '.net', '.epcb', '.epro', '.epro2', '.epru', '.hyp', '.tgz', '.tar', '.gz', '.z', '.zip', '.rar', '.7z', '.gr']);
const allowed = new Set();
let window;
let db;
let scanGeneration = 0;
let quitting = false;
app.setName('BoardPilot');
// Product language stays English even when Windows uses another locale.
app.commandLine.appendSwitch('lang', 'en-US');
// The display name changed; keep the existing profile, SQLite and Chromium storage.
// R89_DATA_DIR remains available for portable installations and isolated release QA.
app.setPath('userData', process.env.R89_DATA_DIR ? path.resolve(process.env.R89_DATA_DIR) : path.join(app.getPath('appData'), 'R89 BoardView'));
if (process.platform === 'win32') app.setAppUserModelId('ro.r89.boardview');
protocol.registerSchemesAsPrivileged([{ scheme: 'r89', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

const canonicalKey = (p) => process.platform === 'win32' ? p.toLowerCase() : p;
const within = (root, p) => {
  const rel = path.relative(canonicalKey(root), canonicalKey(p));
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
};
const keyOK = (id) => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id);
function safeObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid workspace data.');
  const json = JSON.stringify(value);
  if (json.length > 2 * 1024 * 1024) throw new Error('Workspace exceeds the 2 MB limit. Export and archive some notes first.');
  return json;
}
function register(channel, handler) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (event.sender !== window?.webContents || event.senderFrame !== window.webContents.mainFrame || !event.senderFrame.url.startsWith('r89://app/')) throw new Error('Untrusted request.');
    return handler(...args);
  });
}
async function authorize(p) {
  if (typeof p !== 'string' || p.length > 32768) throw new Error('Invalid file path.');
  const resolved = await realpath(p);
  allowed.add(canonicalKey(resolved));
  return resolved;
}
async function checkedPath(p) {
  if (typeof p !== 'string') throw new Error('Invalid file path.');
  const resolved = await realpath(p);
  if (!allowed.has(canonicalKey(resolved))) {
    const record = db.prepare('SELECT root FROM library WHERE path = ?').get(p);
    if (!record || !within(await realpath(record.root), resolved)) throw new Error('Open this file using the file picker or library first.');
    allowed.add(canonicalKey(resolved));
  }
  return resolved;
}
async function fileInfo(p) {
  const info = await stat(p);
  if (!info.isFile() || info.size > MAX_FILE) throw new Error('Choose a file smaller than 512 MB.');
  return { path: p, name: path.basename(p), size: info.size, modified: info.mtimeMs, extension: path.extname(p).toLowerCase() };
}
async function payload(p) {
  const resolved = await checkedPath(p);
  const info = await fileInfo(resolved);
  const bytes = await readFile(resolved);
  return { ...info, data: new Uint8Array(bytes), hash: createHash('sha256').update(bytes).digest('hex') };
}
async function pdfCandidates(p) {
  const result = [];
  const parents = [path.dirname(p), path.dirname(path.dirname(p))];
  for (const dir of parents) {
    try {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (result.length >= 50) break;
        if (!entry.isFile() || !/\.pdf$/i.test(entry.name) || entry.name.startsWith('._')) continue;
        const pdf = await authorize(path.join(dir, entry.name));
        result.push(await fileInfo(pdf));
      }
    } catch { /* Optional companion folder may not be readable. */ }
    if (result.length) break;
  }
  return result;
}
async function openDocuments(selected) {
  const paths = new Map();
  for (const p of selected) {
    const resolved = await checkedPath(p);
    paths.set(canonicalKey(resolved), resolved);
  }
  const ascFolders = new Set([...paths.values()].filter((p) => /\.asc$/i.test(p)).map((p) => path.dirname(p)));
  for (const folder of ascFolders) {
    const entries = await readdir(folder, { withFileTypes: true });
    for (const entry of entries) if (entry.isFile() && /^(format|parts|pins|nets|nails)\.asc$/i.test(entry.name)) {
      const sibling = await authorize(path.join(folder, entry.name));
      paths.set(canonicalKey(sibling), sibling);
    }
  }
  const files = [];
  for (const item of paths.values()) files.push(await payload(item));
  const board = [...paths.values()].find((p) => !/\.pdf$/i.test(p));
  if (board) db.prepare('INSERT OR REPLACE INTO recent(path, opened) VALUES(?, ?)').run(board, Date.now());
  return { files, candidates: board ? await pdfCandidates(board) : [] };
}
async function scanLibrary(root) {
  const generation = ++scanGeneration;
  root = await realpath(root);
  const rows = [];
  const warnings = [];
  const walk = async (dir, depth) => {
    if (generation !== scanGeneration) throw new Error('Library scan cancelled.');
    if (depth > 32) { warnings.push(`Skipped deeply nested directory: ${dir}`); return; }
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { warnings.push(`Cannot read: ${dir}`); return; }
    for (const entry of entries) {
      if (generation !== scanGeneration) throw new Error('Library scan cancelled.');
      if (entry.isSymbolicLink() || entry.name.startsWith('.') || ['__MACOSX', 'node_modules', '$RECYCLE.BIN'].includes(entry.name)) continue;
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(p, depth + 1);
      else if (entry.isFile()) {
        const ext = path.extname(p).toLowerCase();
        if (!boardExtensions.has(ext) && ext !== '.pdf') continue;
        if (ext === '.asc' && !/^parts\.asc$/i.test(entry.name)) continue;
        try { rows.push({ ...(await fileInfo(p)), root }); } catch { warnings.push(`Cannot index: ${p}`); }
        if (rows.length >= 100000) throw new Error('The library limit is 100,000 files. Choose a smaller folder.');
        if (rows.length % 50 === 0) {
          window?.webContents.send('r89:scan-progress', { count: rows.length, root });
          await new Promise((resolve) => setImmediate(resolve));
        }
      }
    }
  };
  await walk(root, 0);
  if (generation !== scanGeneration) throw new Error('Library scan cancelled.');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM library WHERE root = ?').run(root);
    const insert = db.prepare('INSERT OR REPLACE INTO library(path, name, extension, size, modified, root) VALUES (?, ?, ?, ?, ?, ?)');
    for (const row of rows) insert.run(row.path, row.name, row.extension, row.size, row.modified, root);
    db.prepare('INSERT OR REPLACE INTO roots(path, scanned) VALUES (?, ?)').run(root, Date.now());
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return { count: rows.length, root, warnings };
}
async function init() {
  await mkdir(app.getPath('userData'), { recursive: true });
  db = new DatabaseSync(path.join(app.getPath('userData'), 'workbench.sqlite3'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recent(path TEXT PRIMARY KEY, opened INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS library(path TEXT PRIMARY KEY, name TEXT NOT NULL, extension TEXT NOT NULL, size INTEGER NOT NULL, modified REAL NOT NULL, root TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS roots(path TEXT PRIMARY KEY, scanned INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS pdf_index(path TEXT PRIMARY KEY, modified REAL NOT NULL, size INTEGER NOT NULL, pages INTEGER NOT NULL);
    CREATE VIRTUAL TABLE IF NOT EXISTS pdf_search USING fts5(path UNINDEXED, page UNINDEXED, text, tokenize='unicode61');
    PRAGMA user_version=1;`);
  protocol.handle('r89', async (request) => {
    try {
      const url = new URL(request.url);
      const file = path.resolve(assets, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
      if (url.hostname !== 'app' || !within(assets, file)) return new Response('Forbidden', { status: 403 });
      const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png' };
      return new Response(await readFile(file), { headers: { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' } });
    } catch { return new Response('Not found', { status: 404 }); }
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const scheme = new URL(details.url).protocol;
    callback({ cancel: !['r89:', 'blob:', 'data:', 'devtools:'].includes(scheme) });
  });
  register('r89:pick-board', async () => {
    const extensions = [...boardExtensions].map((e) => e.slice(1));
    const result = await dialog.showOpenDialog(window, {
      title: 'Open boardview or schematic', properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Boardviews, PDF schematics and archives', extensions: [...extensions, 'pdf'] },
        { name: 'Boardviews and archives', extensions },
        { name: 'PDF schematics', extensions: ['pdf'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return openDocuments(await Promise.all(result.filePaths.map(authorize)));
  });
  register('r89:pick-pdf', async () => {
    const result = await dialog.showOpenDialog(window, { title: 'Link schematic PDF', properties: ['openFile'], filters: [{ name: 'PDF schematic', extensions: ['pdf'] }] });
    return result.canceled ? null : payload(await authorize(result.filePaths[0]));
  });
  register('r89:read-pdf', async (p) => {
    if (typeof p !== 'string' || !/\.pdf$/i.test(p)) throw new Error('Choose a PDF file.');
    return payload(p);
  });
  const imagePayload = async (p) => {
    if (typeof p !== 'string' || !/\.(png|jpe?g|webp|bmp)$/i.test(p)) throw new Error('Choose a PNG, JPEG, WebP or BMP image.');
    if ((await stat(p)).size > 20 * 1024 * 1024) throw new Error('Choose an image smaller than 20 MB.');
    return payload(await authorize(p));
  };
  register('r89:pick-image', async () => {
    const result = await dialog.showOpenDialog(window, { title: 'Board photograph', properties: ['openFile'], filters: [{ name: 'Board photograph', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }] });
    return result.canceled ? null : imagePayload(result.filePaths[0]);
  });
  register('r89:restore-image', async (id, side) => {
    if (!keyOK(id) || ![1, 2].includes(side)) throw new Error('Invalid workspace image.');
    const row = db.prepare('SELECT data FROM workspaces WHERE id = ?').get(id);
    const p = row ? JSON.parse(row.data).photos?.[side]?.path : null;
    return p ? imagePayload(p) : null;
  });
  register('r89:open-library', async (p) => /\.pdf$/i.test(p) ? { pdf: await payload(p) } : openDocuments([p]));
  register('r89:recent', () => db.prepare('SELECT path, opened FROM recent ORDER BY opened DESC LIMIT 20').all());
  register('r89:open-recent', async (p) => {
    if (!db.prepare('SELECT path FROM recent WHERE path = ?').get(p)) throw new Error('Unknown recent file.');
    return openDocuments([await authorize(p)]);
  });
  register('r89:library-search', (query = '') => {
    if (typeof query !== 'string' || query.length > 512) throw new Error('Invalid search.');
    const terms = query.trim().split(/\s+/).filter(Boolean).slice(0, 12);
    const clauses = terms.map(() => "path LIKE ? ESCAPE '\\'").join(' AND ');
    const params = terms.map((term) => '%' + term.replace(/[\\%_]/g, '\\$&') + '%');
    return db.prepare(`SELECT * FROM library ${clauses ? `WHERE ${clauses}` : ''} ORDER BY name COLLATE NOCASE LIMIT 500`).all(...params);
  });
  register('r89:library-roots', () => db.prepare('SELECT path, scanned FROM roots').all());
  register('r89:pdf-index-files', () => db.prepare(`SELECT l.*, CASE WHEN p.modified = l.modified AND p.size = l.size THEN p.pages ELSE 0 END AS indexedPages FROM library l LEFT JOIN pdf_index p ON p.path = l.path WHERE l.extension = '.pdf' ORDER BY l.name LIMIT 10000`).all());
  register('r89:save-pdf-index', async (p, modified, pages) => {
    const resolved = await checkedPath(p);
    const info = await fileInfo(resolved);
    if (modified !== info.modified || !Array.isArray(pages) || pages.length > 4096 || pages.some((text) => typeof text !== 'string' || text.length > 2 * 1024 * 1024) || pages.reduce((n, text) => n + text.length, 0) > 50 * 1024 * 1024) throw new Error('Invalid or stale PDF index. Rescan the library.');
    if (!db.prepare('SELECT path FROM library WHERE path = ?').get(p)) throw new Error('PDF is not in the library.');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM pdf_search WHERE path = ?').run(p);
      const insert = db.prepare('INSERT INTO pdf_search(path, page, text) VALUES(?, ?, ?)');
      pages.forEach((text, index) => insert.run(p, index + 1, text));
      db.prepare('INSERT OR REPLACE INTO pdf_index(path, modified, size, pages) VALUES(?, ?, ?, ?)').run(p, info.modified, info.size, pages.length);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  });
  register('r89:find-in-schematics', (query) => {
    if (typeof query !== 'string' || !query.trim() || query.length > 128) return [];
    const phrase = '"' + query.trim().replaceAll('"', '""') + '"';
    return db.prepare(`SELECT pdf_search.path, CAST(pdf_search.page AS INTEGER) AS page, pdf_search.text FROM pdf_search JOIN pdf_index p ON p.path = pdf_search.path JOIN library l ON l.path = p.path AND l.modified = p.modified AND l.size = p.size WHERE pdf_search MATCH ? LIMIT 500`).all(phrase);
  });
  register('r89:scan-library', async (existingRoot) => {
    let root = existingRoot;
    if (root) {
      if (typeof root !== 'string' || !db.prepare('SELECT path FROM roots WHERE path = ?').get(root)) throw new Error('Choose the library folder first.');
    } else {
      const result = await dialog.showOpenDialog(window, { title: 'Choose schematic library', properties: ['openDirectory'] });
      if (result.canceled) return null;
      root = result.filePaths[0];
    }
    return scanLibrary(root);
  });
  register('r89:cancel-scan', () => { scanGeneration++; });
  register('r89:load-workspace', (id) => {
    if (!keyOK(id)) throw new Error('Invalid board identity.');
    const record = db.prepare('SELECT data FROM workspaces WHERE id = ?').get(id);
    return record ? JSON.parse(record.data) : null;
  });
  register('r89:save-workspace', async (id, value) => {
    if (!keyOK(id)) throw new Error('Invalid board identity.');
    const data = safeObject(value), incoming = JSON.parse(data);
    if (incoming.version !== 1 || incoming.boardId !== id || !Array.isArray(incoming.records)) throw new Error('Invalid workspace.');
    const previous = db.prepare('SELECT data FROM workspaces WHERE id = ?').get(id);
    const saved = previous ? JSON.parse(previous.data) : {};
    if (incoming.pdfPath && incoming.pdfPath !== saved.pdfPath) {
      if (typeof incoming.pdfPath !== 'string' || !/\.pdf$/i.test(incoming.pdfPath)) throw new Error('Invalid schematic path.');
      await checkedPath(incoming.pdfPath);
    }
    for (const side of [1, 2]) {
      const p = incoming.photos?.[side]?.path;
      if (p && p !== saved.photos?.[side]?.path) await checkedPath(p);
    }
    db.prepare('INSERT OR REPLACE INTO workspaces(id, data, updated) VALUES (?, ?, ?)').run(id, data, Date.now());
  });
  register('r89:export-workspace', async (value) => {
    const data = safeObject(value);
    const result = await dialog.showSaveDialog(window, { title: 'Export repair notes', defaultPath: 'repair-notes.r89.json', filters: [{ name: 'R89 repair notes', extensions: ['json'] }] });
    if (!result.canceled && result.filePath) await writeFile(result.filePath, data, 'utf8');
    return !result.canceled;
  });
  register('r89:import-workspace', async () => {
    const result = await dialog.showOpenDialog(window, { title: 'Import repair notes', properties: ['openFile'], filters: [{ name: 'R89 repair notes', extensions: ['json'] }] });
    if (result.canceled) return null;
    const info = await stat(result.filePaths[0]);
    if (info.size > 2 * 1024 * 1024) throw new Error('Notes file exceeds 2 MB.');
    return JSON.parse(await readFile(result.filePaths[0], 'utf8'));
  });
  register('r89:restore-pdf', async (id) => {
    if (!keyOK(id)) throw new Error('Invalid board identity.');
    const row = db.prepare('SELECT data FROM workspaces WHERE id = ?').get(id);
    const p = row && JSON.parse(row.data).pdfPath;
    if (!p || typeof p !== 'string' || !/\.pdf$/i.test(p)) return null;
    return payload(await authorize(p));
  });
  // macOS uses the application menu for standard Command-key editing actions.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([
    { label: 'BoardPilot', submenu: [
      { role: 'about', label: 'About BoardPilot' }, { type: 'separator' },
      { role: 'hide', label: 'Hide BoardPilot' }, { role: 'hideOthers', label: 'Hide Others' },
      { role: 'unhide', label: 'Show All' }, { type: 'separator' },
      { role: 'quit', label: 'Quit BoardPilot' },
    ] },
    { label: 'Edit', submenu: [
      { role: 'undo', label: 'Undo' }, { role: 'redo', label: 'Redo' }, { type: 'separator' },
      { role: 'cut', label: 'Cut' }, { role: 'copy', label: 'Copy' },
      { role: 'paste', label: 'Paste' }, { role: 'selectAll', label: 'Select All' },
    ] },
    { label: 'Window', submenu: [
      { role: 'minimize', label: 'Minimize' }, { role: 'zoom', label: 'Zoom' },
      { role: 'close', label: 'Close Window' },
    ] },
  ]) : null);
  // Hidden test windows need offscreen frames for PDF.js' animation-frame render
  // queue. Normal windows render through the desktop compositor as before.
  window = new BrowserWindow({ width: 1600, height: 1000, minWidth: 1000, minHeight: 650, show: false, backgroundColor: '#111820', title: 'BoardPilot', icon: path.join(assets, 'icon.png'), webPreferences: { preload: path.join(here, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, backgroundThrottling: false, offscreen: process.env.R89_TEST === '1', spellcheck: false } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.once('ready-to-show', () => { if (!process.env.R89_TEST) window.show(); });
  await window.loadURL('r89://app/index.html');
  const boardArgument = process.argv.find((arg) => !arg.startsWith('-') && boardExtensions.has(path.extname(arg).toLowerCase()) && path.isAbsolute(arg));
  if (boardArgument) window.webContents.send('r89:opened', await openDocuments([await authorize(boardArgument)]));
  if (!app.isPackaged && process.env.R89_LIBRARY) await scanLibrary(process.env.R89_LIBRARY);
}

const single = app.requestSingleInstanceLock();
if (!single) app.quit();
else {
  app.on('second-instance', () => { if (window) { window.restore(); window.show(); window.focus(); } });
  app.whenReady().then(init).catch((error) => {
    // Quitting during initial navigation can reject loadURL after the UI appears.
    // A native error dialog at that point would block shutdown on macOS.
    if (quitting || window?.isDestroyed()) return;
    console.error(error);
    dialog.showErrorBox('BoardPilot', `Cannot start the application: ${error.message}`);
    app.quit();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { quitting = true; scanGeneration++; });
  // Renderer beforeunload waits for pending saves. Keep SQLite open until then.
  app.on('will-quit', () => { db?.close(); db = undefined; });
}
