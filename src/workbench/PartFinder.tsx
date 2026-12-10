import { useEffect, useState } from 'preact/hooks';
import { FileSearch } from 'lucide-preact';
import { createStore, useStore } from '../app/store';
import { Button, Dialog } from '../app/components/ui';
import { exactRanges } from '../schematic/matching';
import { SchematicDocument } from '../schematic/pdf';
import { errorText, openPdfPayload, searchPdf, selectionName, setPdfPage, workbench } from './state';

const job = createStore({ running: false, done: 0, total: 0, name: '', errors: [] as string[] });
let cancelled = false;
let indexingPdf: SchematicDocument | null = null;
export async function indexSchematicLibrary() {
  if (!window.r89 || job.get().running) return;
  cancelled = false;
  job.set({ running: true, done: 0, total: 0, name: '', errors: [] });
  try {
    const files = (await window.r89.pdfIndexFiles()).filter((f) => !f.indexedPages);
    job.set({ total: files.length });
    for (const [index, file] of files.entries()) {
      if (cancelled) break;
      const pdf = new SchematicDocument();
      indexingPdf = pdf;
      job.set({ name: file.name, done: index });
      try {
        const data = await window.r89.readPdf(file.path);
        if (cancelled) break;
        let protectedPdf = false;
        await pdf.open(new Uint8Array(data.data), () => { protectedPdf = true; void pdf.dispose().catch(() => {}); });
        if (protectedPdf) throw new Error('Password required; open this PDF separately.');
        await pdf.index(() => {});
        if (cancelled) break;
        if (!pdf.textItems) throw new Error('No searchable text (OCR required).');
        await window.r89.savePdfIndex(file.path, data.modified, pdf.pages.map((p) => p.items.map((item) => item.str).join(' ')));
      } catch (error) {
        if (!cancelled) job.set({ errors: [...job.get().errors, `${file.name}: ${errorText(error)}`] });
      } finally { await pdf.dispose().catch(() => {}); indexingPdf = null; }
      job.set({ done: index + 1 });
    }
  } catch (error) { job.set({ errors: [...job.get().errors, errorText(error)] }); }
  finally { indexingPdf = null; job.set({ running: false, name: '' }); }
}
export function PartFinderDialog() {
  const status = useStore(job, (s) => s);
  const [query, setQuery] = useState(selectionName());
  const [hits, setHits] = useState<{ path: string; page: number; snippet: string }[]>([]);
  const [count, setCount] = useState({ indexed: 0, total: 0 });
  const [error, setError] = useState('');
  useEffect(() => {
    void window.r89?.pdfIndexFiles().then((files) => setCount({ total: files.length, indexed: files.filter((f) => f.indexedPages > 0).length }));
  }, [status.running, status.done]);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void window.r89?.findInSchematics(query).then((rows) => {
        if (!active) return;
        const found = rows.flatMap((row) => {
          const match = exactRanges(row.text, query)[0];
          return match ? [{ path: row.path, page: row.page, snippet: row.text.slice(Math.max(0, match.start - 50), match.end + 80) }] : [];
        });
        setHits(found);
      }).catch((e) => setError(errorText(e)));
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [query, status.done]);
  const open = async (hit: { path: string; page: number }) => {
    if (!window.r89) return;
    try {
      const file = await window.r89.readPdf(hit.path);
      workbench.set({ panel: null });
      await openPdfPayload(file);
      setPdfPage(hit.page); searchPdf(query, true);
    } catch (e) { setError(errorText(e)); }
  };
  return <Dialog title="Find a part or net across schematics" icon={<FileSearch size={19} />} wide onClose={() => workbench.set({ panel: null })}>
    <div class="r89-dialog-body"><p class="text-muted">{count.indexed} of {count.total} library PDFs indexed. Search is local and works offline.</p>
      <div class="flex gap-2"><input class="r89-input flex-1" value={query} onInput={(e) => setQuery(e.currentTarget.value)} placeholder="Exact reference or net, e.g. U9500 or PPBUS_G3H" aria-label="Search all schematics" autoFocus /><Button disabled={status.running || !window.r89 || count.total === 0} onClick={indexSchematicLibrary}>Index schematics</Button></div>
      {status.running && <div role="status" class="r89-message">{status.done} / {status.total} · {status.name}<Button variant="ghost" onClick={() => { cancelled = true; void indexingPdf?.dispose().catch(() => {}); }}>Cancel</Button></div>}
      {(error || status.errors.length > 0) && <details class="text-warn text-[12px]"><summary>{error || `${status.errors.length} PDFs could not be indexed`}</summary>{status.errors.map((e, i) => <p key={i}>{e}</p>)}</details>}
      <div class="r89-library-list">{hits.map((hit) => <button key={`${hit.path}:${hit.page}`} class="r89-library-row" onClick={() => open(hit)}><span class="r89-file-kind">p. {hit.page}</span><span class="flex-1 min-w-0"><strong>{hit.path.split(/[\\/]/).at(-1)}</strong><small>{hit.snippet}</small></span></button>)}{!hits.length && <div class="r89-empty-small">{query ? 'No exact matches in indexed PDFs.' : 'Enter a reference to search.'}</div>}</div>
      <p class="text-muted text-[12px]">{hits.length} matching pages · Selecting a result links that PDF to the current board.</p>
    </div>
  </Dialog>;
}
