import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFDocumentLoadingTask, TextItem } from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { exactRanges, normalizeReference } from './matching';

GlobalWorkerOptions.workerSrc = workerUrl;
export interface PdfHit { page: number; item: number; text: string; x: number; y: number; width: number; height: number }
export interface PdfPageText { items: TextItem[]; width: number; height: number }
export class SchematicDocument {
  document: PDFDocumentProxy | null = null;
  pages: PdfPageText[] = [];
  private loading: PDFDocumentLoadingTask | null = null;
  private disposed = false;
  async open(bytes: Uint8Array, onPassword: (submit: (password: string) => void, reason: number) => void) {
    const base = new URL('./pdf-assets/', document.baseURI).href;
    this.loading = getDocument({ data: bytes.slice(), cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', useSystemFonts: false });
    this.loading.onPassword = onPassword;
    this.document = await this.loading.promise;
    if (this.disposed) { await this.loading.destroy(); throw new Error('PDF loading cancelled.'); }
    return this.document;
  }
  async index(progress: (done: number, total: number) => void) {
    const pdf = this.document;
    if (!pdf) return;
    for (let p = 1; p <= pdf.numPages; p++) {
      if (this.disposed) return;
      const page = await pdf.getPage(p);
      // Match the viewer's text-layer extraction, including boundaries inside
      // tagged PDFs, so search item indices identify the same rendered spans.
      const content = await page.getTextContent({ includeMarkedContent: true, disableNormalization: true });
      const viewport = page.getViewport({ scale: 1 });
      this.pages[p - 1] = { items: content.items.filter((item): item is TextItem => 'str' in item), width: viewport.width, height: viewport.height };
      progress(p, pdf.numPages);
      // Cooperate with rendering and user input even with a 200-page schematic.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  search(query: string, exact = true): PdfHit[] {
    const q = normalizeReference(query);
    if (!q) return [];
    const hits: PdfHit[] = [];
    this.pages.forEach((page, p) => page.items.forEach((item, index) => {
      if (hits.length >= 10000) return;
      if (exact ? exactRanges(item.str, query).length > 0 : normalizeReference(item.str).includes(q)) hits.push({ page: p + 1, item: index, text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height });
    }));
    return hits;
  }
  get textItems() { return this.pages.reduce((n, page) => n + page.items.length, 0); }
  async dispose() { this.disposed = true; await this.loading?.destroy(); this.document = null; this.pages = []; }
}
