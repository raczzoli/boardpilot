import type { BoardModel } from '../model/types';
import { NETFLAG_GROUND, NETFLAG_NOCONNECT } from '../model/types';

export const RATSNEST_MAX_PINS = 4000;
/** Fixed screen-space styling: connection guides stay fine at any zoom. */
export const CONNECTION_LINE_WIDTH = 0.8;
export const CONNECTION_DASH = 0;
export type ConnectionAnchor = { kind: 'pin' | 'via'; index: number };

/**
 * Fan from a selected point (O(n)), or minimum spanning tree (Prim, O(n²)).
 * Pads and vias with known connectivity are included. These "air wires"
 * are inferred connectivity for orientation only, never routed copper.
 * Ground is highlighted by colour only; no-connect markers get no guides.
 */
export function ratsnest(m: BoardModel, nets: number[], style: 'tree' | 'fan' = 'tree', anchor?: ConnectionAnchor): { segs: Float64Array; skipped: number[] } {
  const out: number[] = [];
  const skipped: number[] = [];
  const wanted = new Set(nets);
  if (!wanted.size) return { segs: new Float64Array(0), skipped };
  const viasByNet = new Map<number, number[]>();
  for (let i = 0; i < m.vias.count; i++) {
    const net = m.vias.net[i];
    if (!wanted.has(net)) continue;
    const members = viasByNet.get(net);
    if (members) members.push(i); else viasByNet.set(net, [i]);
  }
  for (const n of wanted) {
    if (n < 0 || n >= m.nets.count || m.nets.flags[n] & (NETFLAG_GROUND | NETFLAG_NOCONNECT)) continue;
    const a = m.nets.pinStart[n],
      b = m.nets.pinStart[n + 1];
    const vias = viasByNet.get(n) ?? [];
    const k = b - a + vias.length;
    if (k < 2) continue;
    // The limit protects the quadratic tree algorithm. Fan rendering remains
    // linear and must still show large signal/power nets when a pad is clicked.
    if (style === 'tree' && k > RATSNEST_MAX_PINS) {
      skipped.push(n);
      continue;
    }
    const xs = new Float64Array(k),
      ys = new Float64Array(k);
    let root = 0;
    for (let i = 0; i < b - a; i++) {
      const p = m.nets.pinIndex[a + i];
      xs[i] = m.pins.x[p];
      ys[i] = m.pins.y[p];
      if (anchor?.kind === 'pin' && anchor.index === p) root = i;
    }
    for (let i = 0; i < vias.length; i++) {
      const via = vias[i], at = b - a + i;
      xs[at] = m.vias.x[via]; ys[at] = m.vias.y[via];
      if (anchor?.kind === 'via' && anchor.index === via) root = at;
    }
    if (style === 'fan') {
      for (let i = 0; i < k; i++) if (i !== root && (xs[i] !== xs[root] || ys[i] !== ys[root])) out.push(xs[root], ys[root], xs[i], ys[i]);
      continue;
    }
    const inTree = new Uint8Array(k);
    const dist = new Float64Array(k).fill(Infinity);
    const from = new Int32Array(k).fill(-1);
    dist[0] = 0;
    for (let it = 0; it < k; it++) {
      let u = -1,
        best = Infinity;
      for (let i = 0; i < k; i++)
        if (!inTree[i] && dist[i] < best) {
          best = dist[i];
          u = i;
        }
      if (u < 0) break;
      inTree[u] = 1;
      if (from[u] >= 0) out.push(xs[from[u]], ys[from[u]], xs[u], ys[u]);
      for (let i = 0; i < k; i++) {
        if (inTree[i]) continue;
        const d = (xs[i] - xs[u]) ** 2 + (ys[i] - ys[u]) ** 2;
        if (d < dist[i]) {
          dist[i] = d;
          from[i] = u;
        }
      }
    }
  }
  return { segs: Float64Array.from(out), skipped };
}
