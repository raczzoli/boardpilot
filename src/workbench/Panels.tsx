import { BookOpen, FileText, FolderOpen, GitFork, Link2, NotebookPen, RefreshCw, Search, X } from 'lucide-preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LibraryEntry } from '../desktop';
import { selectNet, selectPart, selectPin } from '../app/actions';
import { setPrefs, store, toast, useStore } from '../app/store';
import { Button, Dialog, IconButton } from '../app/components/ui';
import type { BoardModel } from '../model/types';
import { NETFLAG_NOCONNECT } from '../model/types';
import { errorText, openPdfPayload, persistWorkspace, pickPdf, receiveBoard, selectionName, showSchematic, validateWorkspace, workbench, type RepairRecord } from './state';

export function WorkbenchToolbar() {
  const s = useStore(workbench, (state) => ({ panel: state.panel, split: state.split, workspace: state.workspace, persistence: state.persistence }));
  const board = useStore(store, (state) => state.board);
  const dual = useStore(store, (state) => state.prefs.dualSides);
  return <div class="r89-workspace-bar">
    <span class="r89-workspace-title">REPAIR WORKSPACE</span>
    <Button onClick={() => workbench.set({ panel: 'library' })}><BookOpen size={14} />Library</Button>
    <Button onClick={pickPdf}><Link2 size={14} />Link PDF</Button>
    <Button disabled={!board?.model.caps.sides} aria-pressed={dual} onClick={() => setPrefs({ dualSides: !dual })}>Both sides</Button>
    <Button disabled={!board} onClick={() => workbench.set({ panel: 'multisearch' })}><GitFork size={14} />Common nets</Button>
    <Button disabled={!board?.model.nets.count} onClick={() => workbench.set({ panel: 'networklinks' })}>Network links</Button>
    <Button disabled={!s.workspace} onClick={() => workbench.set({ panel: 'photos' })}>Board photos</Button>
    <Button onClick={() => workbench.set({ panel: 'partfinder' })}><Search size={14} />Part finder</Button>
    <Button disabled={!s.workspace} onClick={() => workbench.set({ panel: 'notes' })}><NotebookPen size={14} />Notes & measurements{s.workspace?.records.length ? ` (${s.workspace.records.length})` : ''}</Button>
    <div class="flex-1" />
    {s.persistence === 'error' && <span class="text-err text-[12px]">Changes could not be saved</span>}
    {s.persistence === 'saving' && <span class="text-muted text-[12px]">Saving…</span>}
    <Button onClick={() => s.split ? workbench.set({ split: false }) : void showSchematic()}>{s.split ? 'Board only' : 'Board + schematic'}</Button>
  </div>;
}

export function LibraryDialog() {
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [roots, setRoots] = useState<{ path: string; scanned: number }[]>([]);
  const [recent, setRecent] = useState<{ path: string; opened: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const refresh = async () => {
    if (!window.r89) return;
    const [files, paths, history] = await Promise.all([window.r89.searchLibrary(query), window.r89.libraryRoots(), window.r89.recent()]);
    setEntries(files); setRoots(paths); setRecent(history);
  };
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => { window.r89?.searchLibrary(query).then((files) => { if (active) setEntries(files); }).catch((e) => setError(errorText(e))); }, 120);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);
  useEffect(() => {
    void refresh().catch((e) => setError(errorText(e)));
    return window.r89?.onScanProgress((progress) => setMessage(`Indexed ${progress.count} files…`));
  }, []);
  const scan = async (root?: string) => {
    if (!window.r89) return;
    setBusy(true); setError(''); setMessage('Scanning library…');
    try { const result = await window.r89.scanLibrary(root); if (result) setMessage(`${result.count} files indexed${result.warnings.length ? ` · ${result.warnings.length} folders or files skipped` : ''}`); else setMessage(''); await refresh(); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };
  const open = async (path: string, fromRecent = false) => {
    if (!window.r89) return;
    setBusy(true); setError('');
    let dismissed = false;
    try {
      const data = fromRecent ? await window.r89.openRecent(path) : await window.r89.openLibrary(path);
      workbench.set({ panel: null });
      dismissed = true;
      if ('pdf' in data) await openPdfPayload(data.pdf); else await receiveBoard(data);
    } catch (e) { if (dismissed) toast(errorText(e)); else { setError(errorText(e)); setBusy(false); } }
  };
  return <Dialog title="Board & schematic library" icon={<BookOpen size={19} />} wide onClose={() => workbench.set({ panel: null })}>
    <div class="r89-dialog-body">
      {!window.r89 && <p>The persistent library is available in the desktop app. You can still open files directly in the browser.</p>}
      <div class="flex gap-2"><Search size={18} class="mt-2 text-muted" /><input class="r89-input flex-1" placeholder="Search board codes, model names or folders…" aria-label="Search library" value={query} onInput={(e) => setQuery(e.currentTarget.value)} autoFocus /><Button disabled={busy || !window.r89} onClick={() => scan()}><FolderOpen size={15} />Add folder</Button></div>
      <div class="r89-library-roots">{roots.map((root) => <div key={root.path}><span title={root.path}>{root.path}</span><IconButton label={`Rescan ${root.path}`} disabled={busy} onClick={() => scan(root.path)}><RefreshCw size={14} /></IconButton></div>)}</div>
      {message && <div role="status" class="r89-message">{message}{busy && <Button variant="ghost" onClick={() => window.r89?.cancelScan()}>Cancel scan</Button>}</div>}
      {error && <div role="alert" class="r89-message error">{error}</div>}
      {!query && recent.length > 0 && <details class="r89-recents"><summary>Recently opened boards</summary>{recent.map((item) => <button key={item.path} onClick={() => open(item.path, true)}>{item.path}</button>)}</details>}
      <div class="r89-library-list" role="list" aria-label="Library results">{entries.map((entry) => <button disabled={busy} role="listitem" key={entry.path} class="r89-library-row" onClick={() => open(entry.path)}>
        {entry.extension === '.pdf' ? <FileText size={20} /> : <GitFork size={20} />}<span class="flex-1 min-w-0"><strong>{entry.name}</strong><small>{entry.path}</small></span><span class="r89-file-kind">{entry.extension.slice(1).toUpperCase()}</span><small>{(entry.size / 1048576).toFixed(1)} MB</small>
      </button>)}{!entries.length && <div class="r89-empty-small">{roots.length ? 'No matching files.' : 'Add your schematic library folder to find boards and PDFs here.'}</div>}</div>
      <p class="text-muted text-[12px]">{entries.length === 500 ? 'First 500 results. Refine the search to narrow the list.' : `${entries.length} files`} · File contents remain on this computer.</p>
    </div>
  </Dialog>;
}

export function commonNets(model: BoardModel, partIndices: number[]): number[] {
  if (!partIndices.length) return [];
  let common: Set<number> | null = null;
  for (const part of partIndices) {
    const nets = new Set<number>();
    for (let pin = model.parts.pinStart[part]; pin < model.parts.pinStart[part] + model.parts.pinCount[part]; pin++) {
      const net = model.pins.net[pin];
      if (net >= 0 && !(model.nets.flags[net] & NETFLAG_NOCONNECT)) nets.add(net);
    }
    const previous: Set<number> | null = common;
    common = previous === null ? nets : new Set<number>(Array.from<number>(previous).filter((n: number) => nets.has(n)));
  }
  return [...(common ?? [])];
}
export function MultiSearchDialog() {
  const board = useStore(store, (s) => s.board);
  const [input, setInput] = useState('');
  const result = useMemo(() => {
    if (!board) return { nets: [], missing: [], parts: [] };
    const names = [...new Set(input.toUpperCase().split(/[\s,;]+/).filter(Boolean))];
    const parts: number[] = [], missing: string[] = [];
    for (const name of names) { const i = board.model.parts.name.findIndex((n) => n.toUpperCase() === name); if (i < 0) missing.push(name); else parts.push(i); }
    return { nets: missing.length || parts.length < 2 ? [] : commonNets(board.model, parts), missing, parts };
  }, [board, input]);
  return <Dialog title="Common nets between components" onClose={() => workbench.set({ panel: null })}>
    <div class="r89-dialog-body"><p>Enter two or more component references. Results contain nets connected to every listed component.</p><input class="r89-input" value={input} onInput={(e) => setInput(e.currentTarget.value)} placeholder="Example: U7000 R7001 C7002" aria-label="Components for common nets" autoFocus />
      {!!result.missing.length && <p class="text-warn">Not found: {result.missing.join(', ')}</p>}
      <div class="r89-common-results">{result.nets.map((n) => <Button key={n} onClick={() => { selectNet(n); workbench.set({ panel: null }); }}>{board!.model.nets.name[n]}</Button>)}</div>
      {result.parts.length >= 2 && !result.missing.length && <p>{result.nets.length} shared nets</p>}
    </div>
  </Dialog>;
}

function currentTarget(): Pick<RepairRecord, 'target' | 'targetKind' | 'position'> {
  const { board, sel } = store.get();
  if (!board || sel.kind === 'none') return { target: 'Board', targetKind: 'board' };
  if (sel.kind === 'pin') {
    const part = board.model.pins.part[sel.index];
    return { target: `${part >= 0 ? board.model.parts.name[part] : 'Testpoint'}.${board.model.pins.number[sel.index]}`, targetKind: 'pin', position: { x: board.model.pins.x[sel.index], y: board.model.pins.y[sel.index], side: board.model.pins.side[sel.index] } };
  }
  const m = board.model;
  const position = sel.kind === 'part' ? { x: m.parts.x[sel.index], y: m.parts.y[sel.index], side: m.parts.side[sel.index] } : sel.kind === 'via' ? { x: m.vias.x[sel.index], y: m.vias.y[sel.index], side: 3 } : undefined;
  return { target: selectionName() || 'Board', targetKind: sel.kind === 'via' ? 'net' : sel.kind, position };
}
function locateRecord(record: RepairRecord) {
  const m = store.get().board?.model;
  if (!m) return;
  const samePosition = (x: number, y: number) => !record.position || Math.abs(record.position.x - x) < 1e-6 && Math.abs(record.position.y - y) < 1e-6;
  if (record.targetKind === 'part') { const i = m.parts.name.findIndex((name, p) => name === record.target && samePosition(m.parts.x[p], m.parts.y[p])); if (i >= 0) selectPart(i); }
  if (record.targetKind === 'net') { const i = m.nets.name.indexOf(record.target); if (i >= 0) selectNet(i); }
  if (record.targetKind === 'pin') { const i = m.pins.number.findIndex((number, pin) => `${m.pins.part[pin] >= 0 ? m.parts.name[m.pins.part[pin]] : 'Testpoint'}.${number}` === record.target && samePosition(m.pins.x[pin], m.pins.y[pin])); if (i >= 0) selectPin(i); }
}
export function NotesDialog() {
  const s = useStore(workbench, (state) => ({ workspace: state.workspace, persistence: state.persistence, boardId: state.boardId }));
  const target = useMemo(currentTarget, []);
  const [editId, setEditId] = useState('');
  const [deleted, setDeleted] = useState<RepairRecord | null>(null);
  const [record, setRecord] = useState({ ...target, text: '', voltage: '', resistance: '', diode: '' });
  const [error, setError] = useState('');
  if (!s.workspace) return null;
  const save = () => {
    if (![record.text, record.voltage, record.resistance, record.diode].some((v) => v.trim())) { setError('Enter a note or measurement.'); return; }
    const updated: RepairRecord = { ...record, id: editId || crypto.randomUUID(), updated: Date.now() };
    persistWorkspace({ records: [updated, ...s.workspace!.records.filter((r) => r.id !== updated.id)] });
    setEditId(''); setRecord({ ...target, text: '', voltage: '', resistance: '', diode: '' }); setError('');
  };
  const importNotes = async () => {
    try {
      const raw = await window.r89?.importWorkspace();
      if (!raw) return;
      const imported = validateWorkspace(raw, s.boardId);
      const merged = new Map(s.workspace!.records.map((r) => [r.id, r]));
      for (const r of imported.records) if (!merged.has(r.id) || merged.get(r.id)!.updated < r.updated) merged.set(r.id, r);
      persistWorkspace({ records: [...merged.values()].sort((a, b) => b.updated - a.updated) });
    } catch (e) { setError(errorText(e)); }
  };
  return <Dialog title="Repair notes & measurements" icon={<NotebookPen size={19} />} wide onClose={() => workbench.set({ panel: null })}>
    <div class="r89-dialog-body"><div class="flex items-center gap-2"><span class="flex-1 text-muted truncate">{s.workspace.boardName}</span><Button disabled={!window.r89} onClick={importNotes}>Import notes</Button><Button disabled={!window.r89} onClick={() => window.r89?.exportWorkspace(s.workspace).catch((e) => toast(errorText(e)))}>Export notes</Button></div>
      <form class="r89-note-form" onSubmit={(e) => { e.preventDefault(); save(); }}><label>Attached to <strong class="font-mono text-accent">{record.target}</strong> · {record.targetKind}</label>
        <textarea class="r89-input" aria-label="Repair note" rows={3} value={record.text} onInput={(e) => setRecord({ ...record, text: e.currentTarget.value })} placeholder="Symptoms, checks, repairs, next steps…" />
        <div class="r89-measurements">{(['voltage', 'resistance', 'diode'] as const).map((field) => <label key={field}>{field === 'voltage' ? 'Voltage (V)' : field === 'resistance' ? 'Resistance (Ω)' : 'Diode mode (V)'}<input class="r89-input" aria-label={field} value={record[field]} onInput={(e) => setRecord({ ...record, [field]: e.currentTarget.value })} placeholder="Not measured" /></label>)}</div>
        <div class="flex items-center gap-3"><Button type="submit" variant="solid">{editId ? 'Update record' : 'Save record'}</Button><span class="text-muted text-[12px]" role="status">{s.persistence === 'saved' ? 'Saved locally' : s.persistence === 'saving' ? 'Saving…' : 'Save failed — export a copy'}</span></div>
      </form>
      {error && <p role="alert" class="text-err">{error}</p>}
      <div aria-live="polite">{deleted && <Button onClick={() => { persistWorkspace({ records: [deleted, ...s.workspace!.records.filter((r) => r.id !== deleted.id)] }); setDeleted(null); }}>Undo deletion of {deleted.target}</Button>}</div>
      <div class="r89-records">{s.workspace.records.map((r) => <article key={r.id}><div class="flex items-center gap-2"><button class="font-mono text-accent" onClick={() => { locateRecord(r); workbench.set({ panel: null }); }}>{r.target}</button><small class="text-faint flex-1">{new Date(r.updated).toLocaleString('en-US')}</small><Button variant="ghost" onClick={() => { setEditId(r.id); setRecord(r); }}>Edit</Button><IconButton label={`Delete note for ${r.target}`} onClick={() => { const before = s.workspace!.records; persistWorkspace({ records: before.filter((item) => item.id !== r.id) }); setDeleted(r); }}><X size={14} /></IconButton></div><p>{r.text}</p><div class="r89-record-values">{r.voltage && <span>Voltage: {r.voltage} V</span>}{r.resistance && <span>Resistance: {r.resistance} Ω</span>}{r.diode && <span>Diode: {r.diode} V</span>}</div></article>)}</div>
    </div>
  </Dialog>;
}
