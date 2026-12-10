import Flatbush from 'flatbush';
import { describe, expect, it } from 'vitest';
import { BoardBuilder } from '../../src/model/builder';
import { SHAPE_CIRCLE, SHAPE_DEFAULT, SHAPE_OBLONG, SHAPE_RECT, SHAPE_ROUNDRECT, type BoardModel, type PadShape } from '../../src/model/types';
import { worldToScreen, type View } from '../../src/render/camera';
import { pick } from '../../src/render/pick';
import { DEFAULT_RENDER_OPTIONS } from '../../src/render/style';
import { buildScene } from '../../src/scene/scene';

const source = { fileName: 'picking', fileSize: 0, formatId: 'test', formatName: 'Test', variant: null, extraFiles: [] };
const view: View = { cx: 0, cy: 0, scale: 30, rot: 0, mirror: false, width: 800, height: 800 };
function picker(m: BoardModel) {
  const scene = buildScene(m);
  const indexes = { pin: scene.pinIndex ? Flatbush.from(scene.pinIndex) : null, part: scene.partIndex ? Flatbush.from(scene.partIndex) : null, via: scene.viaIndex ? Flatbush.from(scene.viaIndex) : null };
  return (x: number, y: number, camera = view, tolerance = 4, options = DEFAULT_RENDER_OPTIONS) => {
    const [sx, sy] = worldToScreen(camera, x, y);
    return pick(m, scene, indexes, camera, options, sx, sy, tolerance);
  };
}
function pair(shape: PadShape, rot = 0, w = 10, h = 10) {
  const b = new BoardBuilder(), part = b.addPart({ name: 'U1', side: 1 });
  for (const x of [0, 20]) b.addPin({ part, x, y: 0, w, h, shape, rot, net: 'SIGNAL' });
  return picker(b.finish(source));
}

describe('pin click targets', () => {
  it.each([SHAPE_DEFAULT, SHAPE_CIRCLE, SHAPE_RECT, SHAPE_ROUNDRECT, SHAPE_OBLONG] as const)('accepts the visible extent of pad shape %s at every camera orientation', (shape) => {
    const hit = pair(shape);
    for (const rot of [0, 90, 180, 270] as const) for (const mirror of [false, true]) {
      for (const [x, y] of [[4.7, 0], [-4.7, 0], [0, 4.7], [0, -4.7]]) {
        expect(hit(x, y, { ...view, rot, mirror })).toEqual({ kind: 'pin', index: 0 });
      }
    }
  });

  it('accepts the ends of long rotated pads and the corners of diagonal square pads', () => {
    for (const shape of [SHAPE_RECT, SHAPE_ROUNDRECT, SHAPE_OBLONG] as const) {
      const hit = pair(shape, 45, 16, 2);
      expect(hit(7.5 / Math.SQRT2, 7.5 / Math.SQRT2)).toEqual({ kind: 'pin', index: 0 });
    }
    const hit = pair(SHAPE_RECT, 45);
    // Both coordinates are inside the pad's local +/-5 edges, but the world Y
    // coordinate lies beyond the old axis-aligned index box.
    expect(hit(0, 9.6 / Math.SQRT2)).toEqual({ kind: 'pin', index: 0 });
    expect(hit(9.6 / Math.SQRT2, 0)).toEqual({ kind: 'pin', index: 0 });
  });

  it('keeps the tolerance at four CSS pixels from the pad edge at different zoom levels', () => {
    const hit = pair(SHAPE_CIRCLE);
    for (const scale of [10, 30, 200]) {
      expect(hit(5 + 3.9 / scale, 0, { ...view, scale })).toEqual({ kind: 'pin', index: 0 });
      expect(hit(5 + 4.1 / scale, 0, { ...view, scale })).toEqual({ kind: 'part', index: 0 });
      expect(hit(10, 0, { ...view, scale })).toEqual({ kind: 'part', index: 0 });
    }
  });

  it('includes the minimum visible pad size when zoomed out', () => {
    const camera = { ...view, scale: 1 };
    expect(pair(SHAPE_CIRCLE, 0, 0.1, 0.1)(0.7, 0, camera, 0)).toEqual({ kind: 'pin', index: 0 });
    expect(pair(SHAPE_CIRCLE, 0, 0.1, 0.1)(4.7, 0, camera)).toEqual({ kind: 'pin', index: 0 });
    expect(pair(SHAPE_RECT, 45, 0.1, 0.1)(0, Math.SQRT2 * 0.7, camera, 0)).toEqual({ kind: 'pin', index: 0 });
  });

  it('chooses the pad under the pointer and the nearest pad when BGA tolerances overlap', () => {
    const b = new BoardBuilder(), part = b.addPart({ name: 'BGA', side: 1 });
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) b.addPin({ part, x: x * 0.5, y: y * 0.5, w: 0.4, h: 0.4, shape: SHAPE_CIRCLE });
    const hit = picker(b.finish(source));
    expect(hit(0.19, 0)).toEqual({ kind: 'pin', index: 0 });
    expect(hit(0.31, 0)).toEqual({ kind: 'pin', index: 1 });
    expect(hit(0.24, 0)).toEqual({ kind: 'pin', index: 0 });
    expect(hit(0.26, 0)).toEqual({ kind: 'pin', index: 1 });
    expect(hit(0.25, 0.25, { ...view, scale: 80 })).toEqual({ kind: 'part', index: 0 });
  });

  it('respects front/back visibility and pin-layer controls', () => {
    const b = new BoardBuilder();
    for (const side of [1, 2] as const) {
      const part = b.addPart({ name: `U${side}`, side });
      b.addPin({ part, x: 0, y: 0, w: 10, h: 10, shape: SHAPE_CIRCLE, hole: 2 });
    }
    const hit = picker(b.finish(source));
    expect(hit(4.5, 0)).toEqual({ kind: 'pin', index: 0 });
    expect(hit(4.5, 0, view, 4, { ...DEFAULT_RENDER_OPTIONS, side: 2 })).toEqual({ kind: 'pin', index: 1 });
    expect(hit(0, 0)).toEqual({ kind: 'pin', index: 0 }); // Drilled pad centre.
    expect(hit(4.5, 0, view, 4, { ...DEFAULT_RENDER_OPTIONS, showPins: false })).toEqual({ kind: 'part', index: 0 });
  });
});
