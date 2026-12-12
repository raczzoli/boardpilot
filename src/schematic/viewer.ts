import { AnnotationEditorType, AnnotationMode } from 'pdfjs-dist';
import { EventBus, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';
import type { PDFPageView } from 'pdfjs-dist/types/web/pdf_page_view';
import { BoardReferences, exactRanges, normalizeReference } from './matching';
import type { PdfHit, SchematicDocument } from './pdf';

export interface PdfNavigation { page: number; hit?: PdfHit }
interface Highlights { references: BoardReferences | null; query: string; exact: boolean; active?: PdfHit }
interface ViewerEvents { page: (page: number) => void; scale: (scale: number) => void; error: (error: unknown) => void; interact?: () => void }

/** PDF.js owns page layout, native rotation, rendering priority and canvas eviction. */
export class SchematicViewer {
  private readonly viewer: PDFViewer;
  private readonly abort = new AbortController();
  private readonly resize: ResizeObserver;
  private ready = false;
  private fitting = true;
  private pending: PdfNavigation | null = null;
  private navigationId = 0;
  private highlights: Highlights = { references: null, query: '', exact: true };
  private decorated = new WeakMap<HTMLElement, string>();
  private referenceVersion = 0;

  constructor(private readonly pdf: SchematicDocument, container: HTMLDivElement, pages: HTMLDivElement, private readonly events: ViewerEvents) {
    const eventBus = new EventBus();
    const opts = { signal: this.abort.signal };
    const options = {
      container, viewer: pages, eventBus, abortSignal: this.abort.signal,
      annotationMode: AnnotationMode.ENABLE, annotationEditorMode: AnnotationEditorType.DISABLE,
      imageResourcesPath: new URL('./pdf-assets/images/', document.baseURI).href,
      enableAutoLinking: false, maxCanvasPixels: 16_000_000, maxCanvasDim: 8192,
    };
    this.viewer = new PDFViewer(options);
    eventBus.on('pagesinit', () => {
      this.ready = true;
      this.viewer.currentScaleValue = 'page-width';
      if (this.pending) this.navigate(this.pending);
    }, opts);
    eventBus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => events.page(pageNumber), opts);
    eventBus.on('scalechanging', ({ scale }: { scale: number }) => events.scale(scale), opts);
    eventBus.on('pagerendered', ({ error }: { error?: unknown }) => { if (error) events.error(error); }, opts);
    eventBus.on('textlayerrendered', ({ pageNumber, error }: { pageNumber: number; error?: unknown }) => {
      if (error) { events.error(error); return; }
      const view = this.page(pageNumber);
      if (view?.textLayer) this.decorated.delete(view.textLayer.div);
      this.decoratePage(pageNumber);
    }, opts);
    // User input cancels a late search focus, so a slow page cannot pull them back.
    const cancelFocus = () => { this.pending = null; this.navigationId++; events.interact?.(); };
    container.addEventListener('wheel', cancelFocus, { ...opts, passive: true });
    container.addEventListener('pointerdown', cancelFocus, opts);
    container.addEventListener('keydown', cancelFocus, opts);
    this.resize = new ResizeObserver(() => {
      if (!this.ready || this.abort.signal.aborted) return;
      if (this.fitting) this.viewer.currentScaleValue = 'page-width';
      this.viewer.update();
    });
    this.resize.observe(container);
    this.viewer.setDocument(pdf.document);
    void this.viewer.pagesPromise.catch((error: unknown) => { if (!this.abort.signal.aborted) events.error(error); });
  }

  private page(number: number): PDFPageView | undefined { return this.viewer.getPageView(number - 1) as PDFPageView | undefined; }

  setHighlights(highlights: Highlights) {
    if (highlights.references !== this.highlights.references) this.referenceVersion++;
    this.highlights = highlights;
    for (const view of this.viewer.getCachedPageViews() as Set<PDFPageView>) if (view.id !== null) this.decoratePage(view.id);
  }

  private decoratePage(number: number) {
    const root = this.page(number)?.textLayer?.div;
    const text = this.pdf.pages[number - 1];
    if (!root || !text) return;
    const { references, query, exact, active } = this.highlights;
    const key = JSON.stringify([this.referenceVersion, query, exact, active?.page, active?.item]);
    if (this.decorated.get(root) !== key) {
      // Empty text items produce line breaks but no DOM span. Marked-content
      // wrappers also are not text items; exclude both when mapping the index.
      // Accessibility linking may remove role="presentation" from text spans;
      // their explicit direction remains, unlike marked-content wrappers.
      const spans = root.querySelectorAll<HTMLElement>('span[dir]');
      let next = 0;
      for (const [index, item] of text.items.entries()) {
        if (!item.str) continue;
        const span = spans[next++];
        if (!span) break;
        span.dataset.pdfItem = String(index);
        const targets = references?.resolve(item.str) ?? [];
        if (targets.length) {
          span.dataset.reference = 'true';
          span.title = `Show ${targets.map((target) => target.name).join(', ')} on the board`;
        } else { delete span.dataset.reference; span.removeAttribute('title'); }
        const matched = !!query && (exact ? exactRanges(item.str, query).length > 0 : normalizeReference(item.str).includes(normalizeReference(query)));
        span.classList.toggle('r89-match', matched);
        span.classList.toggle('r89-active-match', matched && active?.page === number && active.item === index);
      }
      this.decorated.set(root, key);
    }
    const hit = this.pending?.hit;
    if (hit?.page === number) {
      const span = root.querySelector<HTMLElement>(`[data-pdf-item="${hit.item}"]`);
      if (span && !root.hidden) {
        this.pending = null;
        span.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      }
    }
  }

  navigate(request: PdfNavigation) {
    this.pending = request;
    const id = ++this.navigationId;
    if (!this.ready) return;
    void this.pdf.document!.getPage(request.page).then((page) => {
      if (this.abort.signal.aborted || id !== this.navigationId) return;
      const view = this.page(request.page);
      if (!view) return;
      // Distant pages may still have the first page's provisional size/rotation.
      if (!view.pdfPage) view.setPdfPage(page);
      if (request.hit) {
        this.fitting = false;
        this.viewer.currentScale = Math.max(0.5, Math.min(2, 18 / Math.max(request.hit.height, 6))) / (96 / 72);
        this.viewer.scrollPageIntoView({
          pageNumber: request.page,
          destArray: [null, { name: 'XYZ' }, request.hit.x, request.hit.y, null],
          ignoreDestinationZoom: true, center: 'both',
        });
        this.decoratePage(request.page);
      } else {
        this.viewer.currentPageNumber = request.page;
        if (this.fitting) this.viewer.currentScaleValue = 'page-width';
        // A portrait/landscape change can resize every preceding page. Finish
        // the jump after fitting, rather than retaining the old scroll location.
        this.viewer.currentPageNumber = request.page;
        this.viewer.update();
        this.pending = null;
      }
    }).catch((error: unknown) => { if (!this.abort.signal.aborted && id === this.navigationId) this.events.error(error); });
  }

  zoom(factor: number) {
    if (!this.ready) return;
    this.pending = null;
    this.navigationId++;
    this.fitting = false;
    this.viewer.currentScale = Math.min(8, Math.max(0.05, this.viewer.currentScale * factor));
  }
  fit() { this.fitting = true; if (this.ready) this.viewer.currentScaleValue = 'page-width'; }
  rotate() { if (this.ready) this.viewer.pagesRotation = (this.viewer.pagesRotation + 90) % 360; }
  dispose() {
    this.ready = false;
    this.pending = null;
    this.resize.disconnect();
    this.viewer.setDocument(null);
    this.abort.abort();
    this.viewer.l10n?.destroy();
  }
}
