import { ChevronLeft, ChevronRight, FileText, Link2, Maximize, Minus, Plus, RotateCw, Unlink, X } from 'lucide-preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { store, useStore } from '../app/store';
import { Button, IconButton } from '../app/components/ui';
import { BoardReferences } from '../schematic/matching';
import { SchematicViewer } from '../schematic/viewer';
import { activateTarget, chooseCandidate, clickSchematicText, closePdf, errorText, nextPdfHit, pdfPageVisible, persistWorkspace, pickPdf, searchPdf, selectPdfHit, setPdfPage, showNetFromPin, workbench } from './state';
import 'pdfjs-dist/web/pdf_viewer.css';

export function SchematicPanel() {
  const s = useStore(workbench, (state) => state);
  const board = useStore(store, (state) => state.board);
  const selection = useStore(store, (state) => state.sel);
  const references = useMemo(() => board ? new BoardReferences(board.model) : null, [board]);
  const [scale, setScale] = useState(1);
  const [password, setPassword] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const viewer = useRef<SchematicViewer | null>(null);
  useEffect(() => {
    if (!s.pdf?.document || !scroll.current || !pages.current) return;
    const instance = new SchematicViewer(s.pdf, scroll.current, pages.current, {
      page: pdfPageVisible, scale: setScale,
      error: (error) => workbench.set({ pdfError: errorText(error) }),
    });
    viewer.current = instance;
    const current = workbench.get();
    instance.navigate(current.pdfNavigation ?? { page: current.page });
    if (current.pdfNavigation) workbench.set({ pdfNavigation: null });
    return () => { viewer.current = null; instance.dispose(); };
  }, [s.pdf, s.pdfLoading]);
  useEffect(() => {
    viewer.current?.setHighlights({ references, query: s.query, exact: s.exact, active: s.hits[s.hitIndex] });
  }, [s.pdf, s.pdfLoading, references, s.query, s.exact, s.hits, s.hitIndex, s.indexed]);
  useEffect(() => {
    if (!viewer.current || !s.pdfNavigation || workbench.get().pdfNavigation !== s.pdfNavigation) return;
    viewer.current.navigate(s.pdfNavigation);
    // A consumed search must not replay when the PDF pane is hidden and reopened.
    workbench.set({ pdfNavigation: null });
  }, [s.pdfNavigation]);
  const zoom = (factor: number) => viewer.current?.zoom(factor);
  return (
    <section class="r89-schematic" aria-label="Schematic PDF" data-testid="schematic-panel" onKeyDown={(event) => {
      if (event.key === 'PageDown') { event.preventDefault(); setPdfPage(s.page + 1); }
      if (event.key === 'PageUp') { event.preventDefault(); setPdfPage(s.page - 1); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); event.stopPropagation(); document.getElementById('r89-pdf-search')?.focus(); }
    }}>
      <div class="r89-pane-header">
        <FileText size={15} /><strong class="truncate flex-1" title={s.pdfName}>{s.pdfName || 'Schematic'}</strong>
        <IconButton label={s.linked ? 'Disable linked navigation' : 'Enable linked navigation'} active={s.linked} onClick={() => workbench.set({ linked: !s.linked })}>{s.linked ? <Link2 size={15} /> : <Unlink size={15} />}</IconButton>
        <Button onClick={pickPdf}>{s.pdf ? 'Change PDF' : 'Link PDF'}</Button>
        {s.pdf && <IconButton label="Unlink PDF" onClick={() => { closePdf(); persistWorkspace({ pdfPath: '', pdfPage: 1 }); }}><X size={15} /></IconButton>}
      </div>
      {s.pdf && <>
        <div class="r89-pdf-search">
          <input id="r89-pdf-search" aria-label="Search schematic" placeholder="Reference, net or text…" value={s.query} onInput={(e) => searchPdf(e.currentTarget.value, s.exact)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); nextPdfHit(e.shiftKey ? -1 : 1); } }} />
          <label class="text-[11px] flex items-center gap-1"><input type="checkbox" checked={s.exact} onChange={(e) => searchPdf(s.query, e.currentTarget.checked)} />Exact</label>
          <span class="text-[11px] text-muted whitespace-nowrap" data-testid="pdf-result-count">{s.hits.length ? `${s.hitIndex + 1} / ${s.hits.length}` : s.query ? 'No matches' : ''}</span>
          <IconButton label="Previous schematic match" disabled={!s.hits.length} onClick={() => nextPdfHit(-1)}><ChevronLeft size={14} /></IconButton>
          <IconButton label="Next schematic match" disabled={!s.hits.length} onClick={() => nextPdfHit(1)}><ChevronRight size={14} /></IconButton>
        </div>
        {s.hits.length > 1 && <select class="r89-pdf-occurrences" aria-label="Schematic occurrences" value={s.hitIndex} onChange={(e) => selectPdfHit(Number(e.currentTarget.value))}>
          {s.hits.map((hit, index) => <option key={`${hit.page}:${hit.item}`} value={index}>Page {hit.page} · {hit.text.slice(0, 100)} · occurrence {index + 1}</option>)}
        </select>}
        <div class="r89-pdf-controls">
          <IconButton label="Previous PDF page" disabled={s.page <= 1} onClick={() => setPdfPage(s.page - 1)}><ChevronLeft size={15} /></IconButton>
          <input aria-label="PDF page" type="number" min="1" max={s.totalPages} value={s.page} onChange={(e) => setPdfPage(Number(e.currentTarget.value))} />
          <span class="text-muted text-[11px]">/ {s.totalPages}</span>
          <IconButton label="Next PDF page" disabled={s.page >= s.totalPages} onClick={() => setPdfPage(s.page + 1)}><ChevronRight size={15} /></IconButton>
          <div class="flex-1" />
          {selection.kind === 'pin' && <Button variant="ghost" onClick={showNetFromPin}>Find pin net</Button>}
          <IconButton label="Zoom PDF out" onClick={() => zoom(1 / 1.25)}><Minus size={15} /></IconButton>
          <span class="text-[11px] tabular">{Math.round(scale * 100)}%</span>
          <IconButton label="Zoom PDF in" onClick={() => zoom(1.25)}><Plus size={15} /></IconButton>
          <IconButton label="Fit schematic width" onClick={() => viewer.current?.fit()}><Maximize size={15} /></IconButton>
          <IconButton label="Rotate schematic" onClick={() => viewer.current?.rotate()}><RotateCw size={15} /></IconButton>
        </div>
      </>}
      {s.pdfError && <div class="r89-message error" role="alert">{s.pdfError}</div>}
      {s.pdfLoading && !s.password && <div class="r89-message" role="status">Opening schematic…</div>}
      {s.password && <form class="r89-message flex gap-2" onSubmit={(e) => { e.preventDefault(); s.password?.submit(password); setPassword(''); workbench.set({ password: null }); }}>
        <label>{s.password.reason === 2 ? 'Incorrect password. Try again.' : 'PDF password'}<input type="password" autoFocus value={password} onInput={(e) => setPassword(e.currentTarget.value)} /></label><Button type="submit">Unlock</Button><Button onClick={closePdf}>Cancel</Button>
      </form>}
      <div class="r89-pdf-host"><div ref={scroll} class="r89-pdf-scroll" tabIndex={0} aria-label="Schematic document" onWheel={(e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1); } }}>
        {!s.pdf && <div class="r89-pdf-empty">
          <FileText size={38} class="text-faint" />
          <h2>Board and schematic, together</h2>
          <p>Link a PDF. Select a component on the board to find it in the schematic. Click its reference in the PDF to return to the board.</p>
          <Button variant="solid" onClick={pickPdf}>Choose schematic PDF</Button>
          {s.candidates.length > 0 && <div class="r89-candidates"><strong>PDFs near this boardview</strong>{s.candidates.map((file) => <button key={file.path} title={file.path} onClick={() => chooseCandidate(file.path)}><FileText size={14} /><span>{file.name}</span></button>)}</div>}
        </div>}
        <div ref={pages} class="pdfViewer r89-pdf-pages" style={{ display: s.pdf && !s.pdfLoading ? 'block' : 'none' }} onClick={(event) => {
            const span = (event.target as HTMLElement).closest<HTMLElement>('[data-reference]');
            if (!span) return;
            const selected = window.getSelection()?.toString().trim();
            clickSchematicText(selected || span.textContent || '');
          }} />
      </div></div>
      {s.pdf && <div class="r89-pdf-status" role="status">{s.pdfLoading ? 'Opening schematic…' : s.indexed < s.totalPages ? `Indexing pages ${s.indexed} / ${s.totalPages}…` : `${s.totalPages} ${s.totalPages === 1 ? 'page' : 'pages'} indexed · Scroll through the document · Click a reference to locate it on the board`}</div>}
      {s.choices.length > 0 && <div class="r89-reference-choices"><span>Choose reference</span>{s.choices.map((target) => <Button key={`${target.kind}:${target.index}`} onClick={() => activateTarget(target)}>{target.name} · {target.kind}</Button>)}<IconButton label="Close reference choices" onClick={() => workbench.set({ choices: [] })}><X size={14} /></IconButton></div>}
    </section>
  );
}
