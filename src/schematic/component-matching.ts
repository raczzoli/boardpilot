import Flatbush from 'flatbush';
import type { BoardModel } from '../model/types';
import { NETFLAG_GROUND, NETFLAG_NOCONNECT, NETFLAG_POWER } from '../model/types';
import { normalizeReference, tokenRanges } from './matching';
import type { PdfHit, PdfPageText } from './pdf';

export interface ComponentSearch {
  reference: string;
  numbers: Set<string>;
  names: Set<string>;
  nets: Map<string, number>;
  values: Set<string>;
  pinNet: string;
}

/** Use electrical identity from the board, rather than a dictionary of IC names. */
export function componentSearch(model: BoardModel, part: number, pin = -1): ComponentSearch | null {
  if (part < 0 || part >= model.parts.count) return null;
  const context: ComponentSearch = {
    reference: normalizeReference(model.parts.name[part]), numbers: new Set(), names: new Set(),
    nets: new Map(), values: new Set(), pinNet: '',
  };
  for (const value of [model.parts.value[part], model.parts.footprint[part]]) {
    if (value?.trim()) context.values.add(normalizeReference(value));
  }
  const start = model.parts.pinStart[part], end = start + model.parts.pinCount[part];
  for (let i = start; i < end; i++) {
    if (model.pins.number[i]) context.numbers.add(normalizeReference(model.pins.number[i]));
    const name = normalizeReference(model.pins.name[i]);
    if (name && !/^(?:GND|VSS|NC|N\/C|\d+)$/.test(name)) context.names.add(name);
    const n = model.pins.net[i];
    if (n < 0 || model.nets.flags[n] & (NETFLAG_GROUND | NETFLAG_NOCONNECT)) continue;
    const net = normalizeReference(model.nets.name[n]);
    if (!net) continue;
    context.nets.set(net, model.nets.flags[n] & NETFLAG_POWER ? 0.5 : 1);
    if (i === pin) context.pinNet = net;
  }
  return context;
}

interface Box { x0: number; y0: number; x1: number; y1: number }
interface Label extends Box { item: number; text: string; corners: number[]; height: number }
interface PageLayout { labels: Label[]; index: Flatbush | null }
const layouts = new WeakMap<PdfPageText, PageLayout>();

function layout(page: PdfPageText): PageLayout {
  const cached = layouts.get(page);
  if (cached) return cached;
  const labels: Label[] = [];
  page.items.forEach((item, index) => {
    const text = normalizeReference(item.str);
    const [a, b, c, d, x, y] = item.transform;
    const height = Math.abs(item.height) || Math.hypot(c, d);
    const length = Math.hypot(a, b);
    if (!text || ![a, b, c, d, x, y, item.width, height].every(Number.isFinite) || height <= 0 || !length) return;
    const ux = a / length, uy = b / length;
    const width = Math.abs(item.width);
    const corners = [x, y, x + ux * width, y + uy * width,
      x - uy * height, y + ux * height, x + ux * width - uy * height, y + uy * width + ux * height];
    labels.push({ item: index, text, height, corners,
      x0: Math.min(corners[0], corners[2], corners[4], corners[6]), y0: Math.min(corners[1], corners[3], corners[5], corners[7]),
      x1: Math.max(corners[0], corners[2], corners[4], corners[6]), y1: Math.max(corners[1], corners[3], corners[5], corners[7]) });
  });
  const index = labels.length ? new Flatbush(labels.length) : null;
  for (const label of labels) index!.add(label.x0, label.y0, label.x1, label.y1);
  index?.finish();
  const result = { labels, index };
  layouts.set(page, result);
  return result;
}

const designator = /^(?:[RCULQDJYXFPT]|RN|CN|RP|JP|TP|FB|SW|LED|PU|PC|PR|PQ|PL)[A-Z]?\d+[A-Z]?$/;
const pinNumber = /^(?:[1-9]\d{0,2}|[A-Z]{1,2}\d{1,3})$/;
const pinName = /^[A-Z_][A-Z0-9_+./#-]{1,35}$/;
// Match headings, not symbol attributes such as OMIT_TABLE or TABLE_ALT_HEAD.
const tableHeading = /\b(?:REFERENCE\s+DES(?:IGNATORS?)?|REF\.?\s*DES|BILL\s+OF\s+MATERIALS|BOM|PART\s+(?:NUMBER|NO)|COMPONENT\s+LIST|PIN\s+(?:ASSIGNMENTS?|DEFINITIONS?|DESCRIPTION|NUMBER|NAME)|REVISION\s+HISTORY|CHANGE\s+HISTORY|CONTENTS)\b/;
const prose = /\b(?:SEE|REFER\s+TO|NOTE|REPLACE|REMOVED?|ADDED?|CHANGED?|CONNECT\s+TO|DO\s+NOT|TABLE|REVISION)\b/;
const packageName = /^(?:[A-Z]*BGA|[A-Z]*CSP|[A-Z]*QFN|[A-Z]*DFN|[A-Z]*QFP|SOIC|SOT|MSOP|TSSOP|SOP|DIP)(?:[-_\d].*)?$/;

interface Nearby extends Box { text: string; distance: number; height: number }
function score(page: PdfPageText, hit: PdfHit, context: ComponentSearch): number {
  const item = page.items[hit.item];
  if (!item) return -Infinity;
  const h = Math.abs(item.height) || Math.hypot(item.transform[2], item.transform[3]);
  const length = Math.hypot(item.transform[0], item.transform[1]);
  if (![h, length, item.width, ...item.transform].every(Number.isFinite) || h <= 0 || !length) return -Infinity;
  const ux = item.transform[0] / length, uy = item.transform[1] / length;
  const originX = item.transform[4], originY = item.transform[5], width = Math.abs(item.width) / h;
  const text = normalizeReference(hit.text);
  const standalone = text === context.reference;
  let result = standalone ? 12 : -18;
  if (!standalone && prose.test(text)) result -= 30;
  const data = layout(page);
  // Distances are in the reference label's font size, independent of page size,
  // native rotation, and CAD exports with scaled or rotated text matrices.
  const radius = 30 * h;
  const ids = data.index?.search(originX - radius, originY - radius, originX + radius, originY + radius) ?? [];
  const nearby: Nearby[] = [];
  for (const id of ids) {
    const label = data.labels[id];
    if (label.item === hit.item) continue;
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < label.corners.length; i += 2) {
      const dx = label.corners[i] - originX, dy = label.corners[i + 1] - originY;
      xs.push((dx * ux + dy * uy) / h); ys.push((-dx * uy + dy * ux) / h);
    }
    const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
    const distance = Math.hypot(Math.max(0, -x1, x0 - width), Math.max(0, -y1, y0 - 1));
    if (distance <= 28) nearby.push({ text: label.text, x0, y0, x1, y1, distance, height: label.height / h });
  }
  nearby.sort((a, b) => a.distance - b.distance);
  nearby.length = Math.min(nearby.length, 256);
  const signals = new Map<string, number>(), names = new Set<string>(), numbers = new Set<string>(), pairs = new Set<string>();
  let value = false, packaged = false, heading = false, column = 0, sentence = false, selectedSignal = false;
  for (const label of nearby) {
    const { text: t, distance: d } = label;
    if (d < 12 && tableHeading.test(t)) heading = true;
    if (d < 5 && packageName.test(t)) packaged = true;
    if (d < 5 && context.values.has(t)) value = true;
    if (d < 18 && t !== context.reference && designator.test(t) && Math.abs(label.x0) < 1.5 && label.height > 0.6 && label.height < 1.5) column++;
    if (d < 2 && label.y0 < 0.7 && label.y1 > 0.3 && (prose.test(t) || t.split(/\s+/).length >= 4)) sentence = true;
    // Long sentences mentioning a net are references too; compact electrical
    // labels carry much stronger evidence than words in a paragraph.
    const tokens = tokenRanges(t).map((token) => normalizeReference(token.text));
    if (tokens.length <= 3) for (const token of tokens) {
      const weight = context.nets.get(token);
      if (weight !== undefined) {
        signals.set(token, Math.max(signals.get(token) ?? 0, weight * (1 - d / 32)));
        if (token === context.pinNet && d < 20) selectedSignal = true;
      }
      if (d < 14 && context.names.has(token)) names.add(token);
    }
    if (d >= 16 || label.height > 1.25 || !pinNumber.test(t) || t === context.reference || (!context.numbers.has(t) && label.height >= 0.9)) continue;
    // Pin numbers next to pin names identify a symbol. Bare page cross-references
    // and quantities in a table are weaker evidence, even when they match a pin.
    if (context.numbers.has(t)) numbers.add(t);
    const paired = nearby.some((other) => other !== label && other.text !== context.reference && pinName.test(other.text) && !designator.test(other.text) && !packageName.test(other.text)
      && other.height >= label.height * 0.5 && other.height <= label.height * 2
      && Math.abs(other.y0 - label.y0) < Math.max(0.35, label.height * 0.5)
      && Math.max(other.x0 - label.x1, label.x0 - other.x1, 0) < 3);
    if (paired) pairs.add(t);
  }
  result += Math.min(8, [...signals.values()].reduce((sum, weight) => sum + weight, 0)) * 8;
  result += Math.min(names.size, 6) * 4 + Math.min(numbers.size, 6) * 2 + Math.min(pairs.size, 8) * 6;
  if (value) result += 10;
  if (packaged) result += 5;
  // A selected pin can disambiguate separate units of the same IC, but a net
  // name alone must not promote a block diagram above an actual pin symbol.
  if (selectedSignal && (pairs.size >= 2 || numbers.size >= 2)) result += 24;
  if (heading) result -= 55;
  if (column >= 2) result -= Math.min(column, 5) * 5;
  if (sentence) result -= 30;
  return result;
}

/** Keep every occurrence in document order; choose only the automatic destination. */
export function preferredComponentHit(pages: PdfPageText[], hits: PdfHit[], context: ComponentSearch, currentPage: number): number {
  let best = -1, bestScore = -Infinity;
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i], page = pages[hit.page - 1];
    const value = page ? score(page, hit, context) : -Infinity;
    if (best < 0 || value > bestScore || (value === bestScore && hit.page === currentPage && hits[best].page !== currentPage)) {
      best = i; bestScore = value;
    }
  }
  return best;
}
