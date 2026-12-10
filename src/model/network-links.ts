import type { BoardModel } from './types';
import { NETFLAG_GROUND, NETFLAG_NOCONNECT } from './types';

/** Read a resistor's stated value; an absent/ambiguous value is never guessed. */
export function resistanceOhms(raw: string | null): number | null {
  if (!raw) return null;
  const text = raw.trim().replace(/Ω|ohms?/gi, '').trim();
  const embedded = /^([0-9]+)([RrKkMm])([0-9]+)(?:$|[\s/])/.exec(text);
  if (embedded) return Number(`${embedded[1]}.${embedded[3]}`) * ({ r: 1, k: 1000, M: 1e6, m: 0.001 }[embedded[2] === 'R' ? 'r' : embedded[2] === 'K' ? 'k' : embedded[2]] ?? 1);
  const plain = /^([0-9]+(?:\.[0-9]+)?|\.[0-9]+)\s*([RrKkMm]?)(?:$|[\s/])/.exec(text);
  if (!plain) return null;
  return Number(plain[1]) * ({ r: 1, R: 1, k: 1e3, K: 1e3, M: 1e6, m: 0.001 }[plain[2]] ?? 1);
}
export interface LinkOptions { depth: number; maxOhms: number; diodes: boolean; shunts: boolean }
export interface NetworkLinks { nets: number[]; parts: number[]; edges: { from: number; to: number; part: number; depth: number }[]; truncated: boolean }
export function networkLinks(m: BoardModel, start: number, options: LinkOptions): NetworkLinks {
  const result: NetworkLinks = { nets: [], parts: [], edges: [], truncated: false };
  if (start < 0 || start >= m.nets.count) return result;
  const depth = Math.max(0, Math.min(6, Math.floor(options.depth)));
  const maxOhms = Number.isFinite(options.maxOhms) ? Math.max(0, options.maxOhms) : 1;
  const seen = new Set([start]), crossed = new Set<number>();
  const queue = [{ net: start, distance: 0 }];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const { net, distance } = queue[cursor];
    if (distance >= depth || m.nets.flags[net] & (NETFLAG_GROUND | NETFLAG_NOCONNECT)) continue;
    for (let index = m.nets.pinStart[net]; index < m.nets.pinStart[net + 1]; index++) {
      const part = m.pins.part[m.nets.pinIndex[index]];
      if (part < 0 || crossed.has(part)) continue;
      const count = m.parts.pinCount[part], ref = m.parts.name[part];
      const resistor = /^(?:P?R)\d/i.test(ref);
      const knownLink = /^(?:P?L|P?F|FB|FE|BE|JP|LK|I)\d/i.test(ref);
      const diode = options.diodes && /^(?:P?D)\d/i.test(ref);
      if (count !== 2 && !(options.shunts && resistor && count === 4)) continue;
      if (resistor) { const ohms = resistanceOhms(m.parts.value[part]); if (ohms === null || ohms > maxOhms) continue; }
      else if (!knownLink && !diode) continue;
      const other = new Set<number>();
      for (let p = m.parts.pinStart[part]; p < m.parts.pinStart[part] + count; p++) if (m.pins.net[p] !== net) other.add(m.pins.net[p]);
      if (other.size !== 1) continue;
      const to = [...other][0];
      if (to < 0 || m.nets.flags[to] & (NETFLAG_GROUND | NETFLAG_NOCONNECT)) continue;
      if (!seen.has(to) && seen.size >= 512) { result.truncated = true; continue; }
      crossed.add(part);
      result.edges.push({ from: net, to, part, depth: distance + 1 });
      if (!seen.has(to)) { seen.add(to); queue.push({ net: to, distance: distance + 1 }); }
    }
  }
  result.nets = [...seen]; result.parts = [...crossed];
  return result;
}
