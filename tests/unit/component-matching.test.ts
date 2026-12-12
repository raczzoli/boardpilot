import { describe, expect, it } from 'vitest';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { BoardBuilder } from '../../src/model/builder';
import { componentSearch, preferredComponentHit } from '../../src/schematic/component-matching';
import { exactRanges } from '../../src/schematic/matching';
import type { PdfHit, PdfPageText } from '../../src/schematic/pdf';

const source = { fileName: 'component-context', fileSize: 1, formatId: 'test', formatName: 'Test', variant: null, extraFiles: [] };
function board() {
  const b = new BoardBuilder();
  const u = b.addPart({ name: 'U7000', value: 'CHARGER123', footprint: 'QFN-6' });
  for (const [i, name, net] of [[1, 'VIN', '+19V'], [2, 'ENABLE', 'CHGR_EN'], [3, 'SCL', 'SMB_SCL'], [4, 'SDA', 'SMB_SDA'], [5, 'OUT', 'PPBUS'], [6, 'GND', 'GND']] as const)
    b.addPin({ part: u, x: i, y: 0, number: String(i), name, net });
  return b.finish(source);
}
const model = board();
const context = componentSearch(model, 0)!;
function label(str: string, x: number, y: number, size = 10): TextItem {
  return { str, dir: 'ltr', transform: [size, 0, 0, size, x, y], width: str.length * size * 0.5, height: size, fontName: 'test', hasEOL: false };
}
function page(items: TextItem[]): PdfPageText { return { items, width: 900, height: 700 }; }
function hits(pages: PdfPageText[]): PdfHit[] {
  return pages.flatMap((p, index) => p.items.flatMap((item, i) => exactRanges(item.str, 'U7000').length
    ? [{ page: index + 1, item: i, text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height }] : []));
}
function circuit(x = 300, y = 450) {
  const items = [label('U7000', x, y, 12), label('CHARGER123', x, y - 14, 8), label('QFN-6', x, y - 25, 8)];
  for (const [i, name, net] of [[1, 'VIN', '+19V'], [2, 'ENABLE', 'CHGR_EN'], [3, 'SCL', 'SMB_SCL'], [4, 'SDA', 'SMB_SDA']] as const) {
    const row = y - 40 - i * 18;
    items.push(label(String(i), x - 30, row, 8), label(name, x - 15, row, 8), label(net, x - 110, row, 8));
  }
  return items;
}
const table = () => page([
  label('REFERENCE DESIGNATOR', 280, 475), label('DESCRIPTION', 420, 475),
  label('U7000', 300, 450), label('CHARGER123', 420, 450), label('1', 550, 450),
  label('U7100', 300, 430), label('U7200', 300, 410), label('U7300', 300, 390),
]);
const block = () => page([label('U7000', 300, 450, 12), label('Battery charger', 280, 470),
  label('SMB_SCL', 220, 420, 8), label('SMB_SDA', 220, 402, 8), label('68', 400, 420, 8), label('68', 400, 402, 8)]);

describe('Component destinations in schematics', () => {
  it('prefers the circuit over a table, a prose reference, and a connected block diagram', () => {
    const pages = [table(), page([label('Refer to U7000 for the charger circuit', 200, 400)]), block(), page(circuit())];
    const occurrences = hits(pages), before = structuredClone(occurrences);
    for (const currentPage of [1, 2, 3, 4]) expect(preferredComponentHit(pages, occurrences, context, currentPage)).toBe(3);
    expect(occurrences).toEqual(before);
  });

  it('compares local context when a note and the circuit occur on the same page', () => {
    const pages = [page([label('See U7000 for details', 20, 650), ...circuit(450, 300)])];
    expect(preferredComponentHit(pages, hits(pages), context, 1)).toBe(1);
  });

  it('recognizes split prose and a standalone reference cell without relying on text extraction order', () => {
    const pages = [page([label('Refer to', 255, 450), label('U7000', 300, 450), label('for details', 330, 450)]), table(), page(circuit().reverse())];
    expect(preferredComponentHit(pages, hits(pages), context, 1)).toBe(2);
  });

  it('uses pin-label layout when the board omits pin names, values, and matching pin numbers', () => {
    const minimal = { ...context, names: new Set<string>(), numbers: new Set<string>(), values: new Set<string>(), nets: new Map<string, number>() };
    const symbol = circuit().map((item) => /^\d+$/.test(item.str) ? { ...item, str: `A${item.str}` } : item);
    const pages = [table(), block(), page(symbol)];
    expect(preferredComponentHit(pages, hits(pages), minimal, 1)).toBe(2);
  });

  it('does not interpret the OMIT_TABLE symbol attribute as a table heading', () => {
    const pages = [block(), page([...circuit(), label('OMIT_TABLE', 300, 415, 8)])];
    expect(preferredComponentHit(pages, hits(pages), context, 1)).toBe(1);
  });

  it('does not treat ubiquitous ground labels as evidence for the selected component', () => {
    expect(context.nets.has('GND')).toBe(false);
    const pages = [page([label('U7000', 300, 450), ...Array.from({ length: 10 }, (_, i) => label('GND', 250, 430 - i * 10, 8))]), page(circuit())];
    expect(preferredComponentHit(pages, hits(pages), context, 1)).toBe(1);
  });

  it('uses the clicked pin net to choose between equally plausible symbol units', () => {
    const first = circuit(), second = circuit().map((item) => item.str === 'SMB_SCL' ? { ...item, str: 'PPBUS' } : item);
    const pages = [page(first), page(second)], occurrences = hits(pages);
    expect(preferredComponentHit(pages, occurrences, componentSearch(model, 0, 2)!, 2)).toBe(0);
    expect(preferredComponentHit(pages, occurrences, componentSearch(model, 0, 4)!, 1)).toBe(1);
  });

  it.each([0, 90, 180, 270])('works with text matrices rotated %i degrees and scaled coordinates', (angle) => {
    const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), scale = 2.75;
    const pages = [table(), block(), page(circuit())].map((p) => page(p.items.map((item) => {
      const [a, b, d, e, x, y] = item.transform;
      return { ...item, width: item.width * scale, height: item.height * scale,
        transform: [(c * a - s * b) * scale, (s * a + c * b) * scale, (c * d - s * e) * scale, (s * d + c * e) * scale, (c * x - s * y) * scale + 1000, (s * x + c * y) * scale - 200] };
    })));
    expect(preferredComponentHit(pages, hits(pages), context, 1)).toBe(2);
  });

  it('keeps the current page on ties and falls back to document order when context is absent', () => {
    const pages = [page([label('U7000', 50, 50)]), page([label('U7000', 50, 50)])], occurrences = hits(pages);
    expect(preferredComponentHit(pages, occurrences, context, 2)).toBe(1);
    expect(preferredComponentHit(pages, occurrences, context, 3)).toBe(0);
    expect(preferredComponentHit(pages, [], context, 1)).toBe(-1);
    expect(componentSearch(model, -1)).toBeNull();
  });
});
