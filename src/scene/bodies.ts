import { type BoardModel, PARTFLAG_MECHANICAL, SHAPE_OBLONG, SHAPE_RECT, SHAPE_ROUNDRECT } from '../model/types';

/** Compact presentation outlines; original package geometry stays in the model. */
export function partBody(m: BoardModel, hw: Float32Array, hh: Float32Array, k: number, typicalPin: number): { segs: number[]; derived: boolean } {
  const { parts, pins } = m;
  const start = parts.pinStart[k], count = parts.pinCount[k];
  const source = Array.from(parts.bodySegs.subarray(parts.bodyStart[k] * 4, parts.bodyStart[k + 1] * 4));
  const rectangle = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];
  if (!count || parts.flags[k] & PARTFLAG_MECHANICAL) {
    if (source.length) return { segs: source, derived: false };
    let [x0, y0, x1, y1] = parts.bbox.subarray(4 * k, 4 * k + 4);
    if (![x0, y0, x1, y1].every(Number.isFinite)) return { segs: [], derived: true };
    if (x1 === x0 && y1 === y0) { const r = typicalPin * 2; x0 -= r; y0 -= r; x1 += r; y1 += r; }
    return { segs: rectangle(x0, y0, x1, y1), derived: !parts.bboxFromFile[k] };
  }

  // Work in the package's axes so diagonal parts do not get oversized,
  // axis-aligned frames. Account for the actual rotated pad shape as well.
  let angle = Number.isFinite(parts.rot[k]) ? parts.rot[k] * Math.PI / 180 : 0;
  if (!Number.isFinite(parts.rot[k]) && count === 2) angle = Math.atan2(pins.y[start + 1] - pins.y[start], pins.x[start + 1] - pins.x[start]);
  const cos = Math.cos(angle), sin = Math.sin(angle), ox = pins.x[start], oy = pins.y[start];
  const local = (x: number, y: number): [number, number] => [(x - ox) * cos + (y - oy) * sin, -(x - ox) * sin + (y - oy) * cos];
  const world = (x: number, y: number): [number, number] => [ox + x * cos - y * sin, oy + x * sin + y * cos];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, smallest = Infinity;
  for (let i = start; i < start + count; i++) {
    const [x, y] = local(pins.x[i], pins.y[i]);
    let rx = Math.min(hw[i], hh[i]), ry = rx;
    if ([SHAPE_RECT, SHAPE_ROUNDRECT, SHAPE_OBLONG].includes(pins.shape[i])) {
      const rot = pins.rot[i] * Math.PI / 180 - angle, c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      rx = c * hw[i] + s * hh[i]; ry = s * hw[i] + c * hh[i];
    }
    x0 = Math.min(x0, x - rx); y0 = Math.min(y0, y - ry);
    x1 = Math.max(x1, x + rx); y1 = Math.max(y1, y + ry);
    smallest = Math.min(smallest, hw[i], hh[i]);
  }
  // A small clearance instead of adding the largest pad size a second time.
  const gap = smallest * 0.05;
  x0 -= gap; y0 -= gap; x1 += gap; y1 += gap;
  const file = source.length ? source : parts.bboxFromFile[k] ? rectangle(...Array.from(parts.bbox.subarray(k * 4, k * 4 + 4)) as [number, number, number, number]) : [];
  if (file.length) {
    const coords: number[] = [];
    let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
    for (let i = 0; i < file.length; i += 2) {
      const [x, y] = local(file[i], file[i + 1]);
      coords.push(x, y); fx0 = Math.min(fx0, x); fy0 = Math.min(fy0, y); fx1 = Math.max(fx1, x); fy1 = Math.max(fy1, y);
    }
    const tx0 = Math.max(fx0, x0), ty0 = Math.max(fy0, y0), tx1 = Math.min(fx1, x1), ty1 = Math.min(fy1, y1);
    if (tx1 > tx0 && ty1 > ty0 && fx1 > fx0 && fy1 > fy0) {
      const unchanged = tx0 === fx0 && ty0 === fy0 && tx1 === fx1 && ty1 === fy1;
      if (unchanged) return { segs: file, derived: false };
      // Reduce excess margins while keeping the outline's shape and topology.
      const segs: number[] = [];
      for (let i = 0; i < coords.length; i += 2) segs.push(...world(tx0 + (coords[i] - fx0) * (tx1 - tx0) / (fx1 - fx0), ty0 + (coords[i + 1] - fy0) * (ty1 - ty0) / (fy1 - fy0)));
      return { segs, derived: true };
    }
  }
  const segs = rectangle(x0, y0, x1, y1);
  for (let i = 0; i < segs.length; i += 2) [segs[i], segs[i + 1]] = world(segs[i], segs[i + 1]);
  return { segs, derived: true };
}
