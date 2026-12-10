import type { BoardModel } from '../model/types';

export type BoardTarget = { kind: 'part' | 'net'; index: number; name: string };
/** Preserve electrical punctuation: USB_D+ and USB_D- are different nets. */
export function normalizeReference(text: string): string {
  return text.normalize('NFKC').replace(/\u00ad/g, '').trim().toUpperCase();
}
export function tokenRanges(text: string): { text: string; start: number; end: number }[] {
  const result = [];
  const regex = /[^\s,;()[\]{}]+/gu;
  for (const match of text.matchAll(regex)) result.push({ text: match[0], start: match.index, end: match.index + match[0].length });
  return result;
}
export function exactRanges(text: string, query: string): { start: number; end: number }[] {
  const q = normalizeReference(query);
  if (!q) return [];
  const source = normalizeReference(text);
  const result = [];
  let from = 0;
  while (from < source.length) {
    const at = source.indexOf(q, from);
    if (at < 0) break;
    const end = at + q.length;
    const identifier = /[\p{L}\p{N}_+./#-]/u;
    if ((at === 0 || !identifier.test(source[at - 1])) && (end === source.length || !identifier.test(source[end]))) result.push({ start: at, end });
    from = end;
  }
  return result;
}
export class BoardReferences {
  private lookup = new Map<string, BoardTarget[]>();
  constructor(model: BoardModel) {
    for (const kind of ['part', 'net'] as const) {
      const names = kind === 'part' ? model.parts.name : model.nets.name;
      names.forEach((name, index) => {
        const key = normalizeReference(name);
        if (!key) return;
        const targets = this.lookup.get(key) ?? [];
        targets.push({ kind, index, name });
        this.lookup.set(key, targets);
      });
    }
  }
  resolve(text: string): BoardTarget[] {
    const exact = this.lookup.get(normalizeReference(text));
    if (exact) return exact;
    const unique = new Map<string, BoardTarget>();
    for (const token of tokenRanges(text)) {
      const matches = this.lookup.get(normalizeReference(token.text)) ?? [];
      for (const match of matches) unique.set(`${match.kind}:${match.index}`, match);
    }
    return [...unique.values()];
  }
}
