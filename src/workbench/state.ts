import type { BoardOpen, DesktopFile, DesktopPayload } from '../desktop';
import { openFiles, selectNet, selectPart, viewer } from '../app/actions';
import { createStore, store, toast } from '../app/store';
import { SchematicDocument, type PdfHit } from '../schematic/pdf';
import { BoardReferences, type BoardTarget } from '../schematic/matching';
import { componentSearch, preferredComponentHit, type ComponentSearch } from '../schematic/component-matching';

export interface RepairRecord {
  id: string; target: string; targetKind: 'board' | 'part' | 'pin' | 'net'; text: string;
  voltage: string; resistance: string; diode: string; updated: number;
  position?: { x: number; y: number; side: number };
}
export interface BoardPhoto { path: string; x: number; y: number; width: number; height: number; rotation: number; mirror: boolean; opacity: number; visible: boolean }
export interface Workspace {
  version: 1; boardId: string; boardName: string; pdfPath: string; pdfPage: number;
  records: RepairRecord[];
  photos?: Partial<Record<'1' | '2', BoardPhoto>>;
}
export interface WorkbenchState {
  boardId: string; boardPath: string; workspace: Workspace | null; persistence: 'loading' | 'saved' | 'saving' | 'error';
  candidates: DesktopFile[]; pdf: SchematicDocument | null; pdfName: string; pdfPath: string; pdfError: string;
  pdfLoading: boolean; indexed: number; totalPages: number; page: number; query: string; exact: boolean;
  hits: PdfHit[]; hitIndex: number; linked: boolean; split: boolean; splitRatio: number;
  queryComponent: ComponentSearch | null; pendingPdfSearch: boolean;
  pdfNavigation: { page: number; hit?: PdfHit } | null;
  panel: null | 'library' | 'notes' | 'multisearch' | 'partfinder' | 'networklinks' | 'photos'; choices: BoardTarget[];
  password: null | { submit: (value: string) => void; reason: number };
}
export const workbench = createStore<WorkbenchState>({
  boardId: '', boardPath: '', workspace: null, persistence: 'saved', candidates: [], pdf: null, pdfName: '', pdfPath: '', pdfError: '',
  pdfLoading: false, indexed: 0, totalPages: 0, page: 1, query: '', exact: true, hits: [], hitIndex: -1,
  queryComponent: null, pendingPdfSearch: false,
  linked: true, split: false, splitRatio: 0.55, panel: null, choices: [], password: null, pdfNavigation: null,
});
let pdfGeneration = 0;
let boardGeneration = 0;
let saveChain = Promise.resolve();
let pendingSaves = 0;
let references: BoardReferences | null = null;
let lastSelection = store.get().sel;
let lastBoard = store.get().board;
let fromPdf = false;
const sources = new WeakMap<File, { path: string; candidates: DesktopFile[]; pdf?: DesktopPayload }>();
let hadBoard = false;

export function errorText(error: unknown): string { return error instanceof Error ? error.message : String(error); }
function emptyWorkspace(id: string, name: string): Workspace { return { version: 1, boardId: id, boardName: name, pdfPath: '', pdfPage: 1, records: [] }; }
export function validateWorkspace(value: unknown, id: string): Workspace {
  if (!value || typeof value !== 'object') throw new Error('Invalid notes file.');
  const v = value as Workspace;
  if (v.version !== 1 || v.boardId !== id || !Array.isArray(v.records) || v.records.length > 10000) throw new Error('These notes belong to a different board or unsupported workspace version.');
  for (const record of v.records) {
    if (!record || !['board', 'part', 'pin', 'net'].includes(record.targetKind) || typeof record.id !== 'string' || typeof record.target !== 'string' || typeof record.text !== 'string' || record.text.length > 100000 || ![record.voltage, record.resistance, record.diode].every((x) => typeof x === 'string') || !Number.isFinite(record.updated)) throw new Error('Invalid repair record.');
    if (record.position && (![record.position.x, record.position.y].every(Number.isFinite) || ![0, 1, 2, 3].includes(record.position.side))) throw new Error('Invalid note position.');
  }
  const photos: Workspace['photos'] = {};
  for (const side of ['1', '2'] as const) {
    const p = v.photos?.[side];
    if (p && typeof p.path === 'string' && [p.x, p.y, p.width, p.height, p.rotation, p.opacity].every(Number.isFinite) && p.width > 0 && p.height > 0 && p.opacity >= 0 && p.opacity <= 1) photos[side] = p;
  }
  return { version: 1, boardId: id, boardName: typeof v.boardName === 'string' ? v.boardName : '', pdfPath: typeof v.pdfPath === 'string' ? v.pdfPath : '', pdfPage: Number.isInteger(v.pdfPage) && v.pdfPage > 0 ? v.pdfPage : 1, records: v.records, photos };
}
export function persistWorkspace(patch: Partial<Workspace>) {
  const s = workbench.get();
  if (!s.workspace || !s.boardId) return;
  const workspace = { ...s.workspace, ...patch, boardId: s.boardId, version: 1 as const };
  workbench.set({ workspace, persistence: 'saving' });
  const id = s.boardId;
  pendingSaves++;
  saveChain = saveChain.catch(() => {}).then(async () => {
    try {
      if (window.r89) await window.r89.saveWorkspace(id, workspace);
      else localStorage.setItem('r89.workspace.' + id, JSON.stringify(workspace));
      if (workbench.get().workspace === workspace) workbench.set({ persistence: 'saved' });
    } catch (error) {
      if (workbench.get().boardId === id) workbench.set({ persistence: 'error' });
      toast(`Notes not saved: ${errorText(error)}. Export a copy before closing.`);
    } finally { pendingSaves--; }
  });
}
async function identify(files: File[]): Promise<string> {
  const chunks = await Promise.all(files.map(async (f) => {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()));
    return f.name.toLowerCase() + ':' + [...hash].map((x) => x.toString(16).padStart(2, '0')).join('');
  }));
  // Single-file identities survive renaming. Multi-file sets include member names.
  if (chunks.length === 1) return chunks[0].slice(chunks[0].lastIndexOf(':') + 1);
  const bytes = new TextEncoder().encode(chunks.sort().join('\n'));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function prepareBoard(files: File[], selection = files) {
  const source = sources.get(files[0]);
  const path = source?.path ?? '', candidates = source?.candidates ?? [];
  const generation = ++boardGeneration;
  const old = store.get().board;
  const previousPdf = workbench.get().pdf;
  await openFiles(files, selection);
  const board = store.get().board;
  if (!board || board === old || generation !== boardGeneration) return false;
  // A PDF explicitly opened before the first board stays visible. Replacing
  // an existing board closes its old schematic, but never a newly dropped PDF.
  if (old && workbench.get().pdf === previousPdf) closePdf();
  references = new BoardReferences(board.model);
  workbench.set({ workspace: null, boardId: '', boardPath: path, candidates, persistence: 'loading' });
  try {
    const id = await identify(files);
    if (generation !== boardGeneration) return false;
    const raw = window.r89 ? await window.r89.loadWorkspace(id) : JSON.parse(localStorage.getItem('r89.workspace.' + id) ?? 'null');
    if (generation !== boardGeneration) return false;
    const workspace = raw ? validateWorkspace(raw, id) : emptyWorkspace(id, board.model.source.fileName);
    workbench.set({ boardId: id, workspace, persistence: 'saved' });
    // Keep saved associations, but opening a board alone never opens its PDF.
    if (workbench.get().pdf) persistWorkspace({ pdfPath: workbench.get().pdfPath, pdfPage: workbench.get().page });
  } catch (error) { workbench.set({ persistence: 'error' }); toast(errorText(error)); }
  return generation === boardGeneration && board === store.get().board;
}
export async function receiveBoard(data: BoardOpen) {
  const files = data.files.map((f) => {
    const file = new File([new Uint8Array(f.data)], f.name, { lastModified: f.modified });
    sources.set(file, { path: f.path, candidates: data.candidates, ...(/\.pdf$/i.test(f.name) ? { pdf: f } : {}) });
    return file;
  });
  await openDocuments(files);
}
export async function openDocuments(files: File[]) {
  const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
  const boards = files.filter((f) => !/\.pdf$/i.test(f.name));
  if (boards.length && !await prepareBoard(boards, files)) return;
  if (pdfs.length) {
    const source = sources.get(pdfs[0]);
    if (source?.pdf) await openPdfPayload(source.pdf);
    else await openPdfBytes(new Uint8Array(await pdfs[0].arrayBuffer()), pdfs[0].name, '');
  }
}
export async function pickBoard() {
  try {
    const data = await window.r89?.pickBoard();
    if (data) await receiveBoard(data);
  } catch (error) { toast(errorText(error)); }
}
export async function pickPdf() {
  if (!window.r89) { document.getElementById('r89-pdf-input')?.click(); return; }
  try { const file = await window.r89.pickPdf(); if (file) await openPdfPayload(file); } catch (error) { workbench.set({ pdfError: errorText(error) }); }
}
export async function chooseCandidate(path: string) {
  try { if (window.r89) await openPdfPayload(await window.r89.readPdf(path)); } catch (error) { workbench.set({ pdfError: errorText(error) }); }
}
export async function showSchematic() {
  const s = workbench.get();
  if (s.pdf) { workbench.set({ split: true }); return; }
  if (s.workspace?.pdfPath && window.r89) {
    try {
      const file = await window.r89.restorePdf(s.boardId);
      if (s.boardId !== workbench.get().boardId) return;
      if (file) { await openPdfPayload(file); setPdfPage(s.workspace.pdfPage); return; }
    } catch { toast('The linked PDF is unavailable. Choose the schematic again.'); }
  }
  await pickPdf();
}
export function closePdf() {
  pdfGeneration++;
  const previous = workbench.get().pdf;
  workbench.set({ pdf: null, pdfName: '', pdfPath: '', pdfError: '', pdfLoading: false, indexed: 0, totalPages: 0, hits: [], hitIndex: -1, query: '', queryComponent: null, pendingPdfSearch: false, page: 1, password: null, split: false, pdfNavigation: null });
  if (previous) void previous.dispose().catch(() => {});
}
export async function openPdfPayload(file: DesktopPayload) {
  await openPdfBytes(new Uint8Array(file.data), file.name, file.path);
  // A password-protected PDF unlocked by the user can now join the local index.
  // Only extracted text is cached; passwords never cross the desktop bridge.
  const s = workbench.get();
  if (window.r89 && s.pdfPath === file.path && s.pdf?.textItems && s.indexed === s.totalPages) {
    try {
      const files = await window.r89.pdfIndexFiles();
      if (files.some((f) => f.path === file.path && f.modified === file.modified)) await window.r89.savePdfIndex(file.path, file.modified, s.pdf.pages.map((p) => p.items.map((item) => item.str).join(' ')));
    } catch { /* Optional library cache never prevents opening a schematic. */ }
  }
}
export async function openPdfBytes(data: Uint8Array, name: string, path: string) {
  closePdf();
  const generation = pdfGeneration;
  const pdf = new SchematicDocument();
  workbench.set({ pdf, pdfLoading: true, pdfName: name, pdfPath: path, split: true });
  try {
    const document = await pdf.open(data, (submit, reason) => {
      if (generation === pdfGeneration) workbench.set({ password: { submit, reason } });
    });
    if (generation !== pdfGeneration) return;
    workbench.set({ pdfLoading: false, totalPages: document.numPages, password: null });
    persistWorkspace({ pdfPath: path, pdfPage: 1 });
    synchronizeSelection();
    await pdf.index((done, total) => {
      if (generation !== pdfGeneration) return;
      workbench.set({ indexed: done, totalPages: total });
      const current = workbench.get();
      if (current.query) searchPdf(current.query, current.exact, (current.pendingPdfSearch && current.linked) || (!current.queryComponent && current.hits.length === 0), current.queryComponent);
    });
    if (generation !== pdfGeneration) return;
    if (pdf.textItems === 0) workbench.set({ pdfError: 'This PDF contains scanned images without searchable text. Viewing works; automatic linking needs a PDF with an OCR text layer.' });
  } catch (error) {
    if (generation === pdfGeneration) workbench.set({ pdfLoading: false, pdfError: errorText(error), password: null });
  }
}
export function setPdfPage(page: number) {
  const total = workbench.get().totalPages;
  if (!Number.isInteger(page) || total < 1) return;
  const next = Math.max(1, Math.min(total, page));
  workbench.set({ page: next, pdfNavigation: { page: next }, pendingPdfSearch: false });
  persistWorkspace({ pdfPage: next });
}
/** Scrolling updates the page indicator without issuing another scroll request. */
export function pdfPageVisible(page: number) {
  const s = workbench.get();
  if (page === s.page || page < 1 || page > s.totalPages) return;
  workbench.set({ page });
  persistWorkspace({ pdfPage: page });
}
export function searchPdf(query: string, exact = true, navigate = true, component: ComponentSearch | null = null) {
  const s = workbench.get();
  const hits = s.pdf?.search(query, exact) ?? [];
  // Compare all pages before following a component. An early table match must
  // not pull the view away while the actual circuit is still being indexed.
  const pending = navigate && !!component && s.indexed < s.totalPages;
  const active = !navigate && query === s.query && exact === s.exact ? s.hits[s.hitIndex] : undefined;
  let index = active ? hits.findIndex((hit) => hit.page === active.page && hit.item === active.item) : -1;
  if (index < 0 && hits.length) index = component && s.pdf
    ? preferredComponentHit(s.pdf.pages, hits, component, s.page)
    : Math.max(0, hits.findIndex((hit) => hit.page === s.page));
  const jump = navigate && !pending && index >= 0;
  workbench.set({ query, exact, hits, hitIndex: index, queryComponent: component, pendingPdfSearch: pending,
    ...(jump ? { page: hits[index].page, pdfNavigation: { page: hits[index].page, hit: hits[index] } } : {}) });
  if (jump && hits[index].page !== s.page) persistWorkspace({ pdfPage: hits[index].page });
}
/** Reading or navigating manually takes precedence over a delayed board click. */
export function cancelPendingPdfSearch() {
  if (workbench.get().pendingPdfSearch) workbench.set({ pendingPdfSearch: false });
}
export function nextPdfHit(delta: number) {
  const s = workbench.get();
  if (!s.hits.length) return;
  selectPdfHit((s.hitIndex + delta + s.hits.length) % s.hits.length);
}
export function selectPdfHit(hitIndex: number) {
  const hit = workbench.get().hits[hitIndex];
  if (!hit) return;
  workbench.set({ hitIndex, page: hit.page, pdfNavigation: { page: hit.page, hit }, pendingPdfSearch: false });
  persistWorkspace({ pdfPage: hit.page });
}
export function activateTarget(target: BoardTarget) {
  fromPdf = true;
  if (target.kind === 'part') selectPart(target.index);
  else selectNet(target.index);
  fromPdf = false;
  workbench.set({ choices: [] });
}
export function clickSchematicText(text: string) {
  if (!references) { toast('Open a boardview to navigate to a component.'); return; }
  const targets = references.resolve(text);
  if (targets.length === 1) activateTarget(targets[0]);
  else if (targets.length > 1) workbench.set({ choices: targets });
  else toast(`“${text.slice(0, 60)}” was not found on this board.`);
}
export function selectionName() {
  const { board, sel } = store.get();
  if (!board) return '';
  const m = board.model;
  if (sel.kind === 'part') return m.parts.name[sel.index];
  if (sel.kind === 'net') return m.nets.name[sel.index];
  if (sel.kind === 'pin') return m.pins.part[sel.index] >= 0 ? m.parts.name[m.pins.part[sel.index]] : m.nets.name[m.pins.net[sel.index]];
  if (sel.kind === 'via') return m.nets.name[m.vias.net[sel.index]];
  return '';
}
export function synchronizeSelection() {
  const s = workbench.get();
  if (!s.linked || !s.pdf || fromPdf) return;
  const name = selectionName();
  if (!name) { cancelPendingPdfSearch(); return; }
  const { board, sel } = store.get();
  const part = sel.kind === 'part' ? sel.index : sel.kind === 'pin' && board ? board.model.pins.part[sel.index] : -1;
  searchPdf(name, true, true, board ? componentSearch(board.model, part, sel.kind === 'pin' ? sel.index : -1) : null);
}
store.subscribe(() => {
  const s = store.get();
  if (hadBoard && !s.board) {
    boardGeneration++;
    closePdf();
    references = null;
    workbench.set({ workspace: null, boardId: '', boardPath: '', candidates: [] });
  }
  hadBoard = !!s.board;
  // A fresh click on the same component is still a navigation request, notably
  // after scrolling away from its PDF occurrence. Unrelated store changes aren't.
  if (s.board !== lastBoard || s.sel !== lastSelection) {
    lastBoard = s.board; lastSelection = s.sel; synchronizeSelection();
  }
});
export function initWorkbench() {
  const off = window.r89?.onOpened((data) => { void receiveBoard(data); });
  const beforeUnload = (event: BeforeUnloadEvent) => {
    if (pendingSaves === 0) return;
    event.preventDefault();
    event.returnValue = '';
    void saveChain.then(() => { if (pendingSaves === 0 && workbench.get().persistence !== 'error') window.close(); });
  };
  window.addEventListener('beforeunload', beforeUnload);
  return () => { off?.(); window.removeEventListener('beforeunload', beforeUnload); };
}
export function showNetFromPin() {
  const s = store.get();
  if (s.board && s.sel.kind === 'pin') {
    const net = s.board.model.pins.net[s.sel.index];
    if (net >= 0) searchPdf(s.board.model.nets.name[net], true);
  }
}
export function restoreCamera() { viewer.fit(); }
