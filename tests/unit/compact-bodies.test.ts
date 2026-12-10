import { describe, expect, it } from 'vitest';
import { BoardBuilder } from '../../src/model/builder';
import { SHAPE_RECT } from '../../src/model/types';
import { buildScene, type Scene } from '../../src/scene/scene';

const source = { fileName: 'bodies', fileSize: 0, formatId: 'test', formatName: 'Test', variant: null, extraFiles: [] };
const box = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];
function bounds(s: Scene, part: number) {
  const segs = [...s.bodySegs.slice(s.bodyStart[part] * 4, s.bodyStart[part + 1] * 4)];
  const xs = segs.filter((_, i) => i % 2 === 0), ys = segs.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
describe('compact component outlines', () => {
  it.each(['derived', 'box', 'outline'])('keeps neighbouring %s bodies apart without changing pad geometry', (kind) => {
    const b = new BoardBuilder();
    for (const base of [0, 3.2]) {
      const part = b.addPart({ name: 'R' + base, ...(kind === 'box' ? { bbox: [base - 1, -1, base + 3, 1] as [number, number, number, number] } : {}), ...(kind === 'outline' ? { body: box(base - 1, -1, base + 3, 1) } : {}) });
      for (const x of [base, base + 2]) b.addPin({ part, x, y: 0, net: 'N', w: 1, h: 1, shape: SHAPE_RECT });
    }
    const m = b.finish(source), original = [...m.parts.bodySegs], pins = [...m.pins.x], scene = buildScene(m);
    const left = bounds(scene, 0), right = bounds(scene, 1);
    expect(left[2]).toBeLessThan(right[0]);
    expect(left[0]).toBeCloseTo(-0.525); expect(left[2]).toBeCloseTo(2.525);
    expect(m.parts.bodySegs).toEqual(Float64Array.from(original)); expect([...m.pins.x]).toEqual(pins);
  });
  it('uses the package axes and rotated rectangular pad edges', () => {
    const b = new BoardBuilder(), part = b.addPart({ name: 'R45', rot: 45 });
    for (const x of [0, 4]) b.addPin({ part, x: x / Math.SQRT2, y: x / Math.SQRT2, net: 'N', w: 2, h: 0.4, shape: SHAPE_RECT, rot: 45 });
    const scene = buildScene(b.finish(source));
    for (let i = 0; i < scene.bodySegs.length; i += 2) {
      const localY = (-scene.bodySegs[i] + scene.bodySegs[i + 1]) / Math.SQRT2;
      expect(Math.abs(localY)).toBeCloseTo(0.21);
    }
  });
  it('preserves mechanical outlines and already compact file bodies', () => {
    const b = new BoardBuilder(), original = box(-3, -3, 3, 3);
    const mount = b.addPart({ name: 'H1', mechanical: true, body: original });
    b.addPin({ part: mount, x: 0, y: 0, net: null, w: 1, h: 1 });
    const chip = b.addPart({ name: 'U1', body: box(9, -1, 11, 1) });
    for (const x of [8, 12]) b.addPin({ part: chip, x, y: 0, net: 'N', w: 1, h: 4, shape: SHAPE_RECT });
    const scene = buildScene(b.finish(source));
    expect([...scene.bodySegs.slice(0, 16)]).toEqual(original);
    expect([...scene.bodySegs.slice(16)]).toEqual(box(9, -1, 11, 1));
    expect([...scene.bodyDerived]).toEqual([0, 0]);
  });
});
