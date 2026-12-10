import { describe, expect, it } from 'vitest';
import { BoardBuilder } from '../../src/model/builder';
import { ratsnest, RATSNEST_MAX_PINS } from '../../src/scene/ratsnest';
import { Viewer } from '../../src/app/viewer';
import { EMPTY_HIGHLIGHT } from '../../src/render/style';
import type { Renderer } from '../../src/render/renderer';

const source = { fileName: 'connections', fileSize: 0, formatId: 'test', formatName: 'Test', variant: null, extraFiles: [] };
function circuit() {
  const b = new BoardBuilder();
  const part = b.addPart({ name: 'J1', side: 1 });
  b.addPin({ part, x: 10, y: 20, net: 'SIGNAL', side: 1 });
  b.addPin({ part, x: 50, y: 80, net: 'SIGNAL', side: 2 });
  b.addPin({ part, x: 100, y: 40, net: 'OTHER', side: 1 });
  b.addPin({ part, x: 110, y: 40, net: null, side: 1 });
  b.addVia(30, 60, 1, 'SIGNAL');
  b.addVia(120, 40, 1, 'OTHER');
  b.addVia(70, 90, 1, 'SIGNAL');
  return b.finish(source);
}
const segments = (s: Float64Array) => Array.from({ length: s.length / 4 }, (_, i) => [...s.slice(i * 4, i * 4 + 4)]);
describe('connection guides from a selected point', () => {
  it('connects the selected pad to pads on either side and vias of the same net only', () => {
    const m = circuit();
    expect(segments(ratsnest(m, [0], 'fan', { kind: 'pin', index: 1 }).segs)).toEqual([
      [50, 80, 10, 20], [50, 80, 30, 60], [50, 80, 70, 90],
    ]);
  });
  it('anchors at a via and also supports nets containing only vias', () => {
    const m = circuit();
    expect(segments(ratsnest(m, [0], 'fan', { kind: 'via', index: 0 }).segs)).toEqual([
      [30, 60, 10, 20], [30, 60, 50, 80], [30, 60, 70, 90],
    ]);
    const b = new BoardBuilder(); b.addVia(1, 2, 1, 'A'); b.addVia(3, 4, 1, 'A');
    expect(segments(ratsnest(b.finish(source), [0], 'fan', { kind: 'via', index: 1 }).segs)).toEqual([[3, 4, 1, 2]]);
  });
  it('draws every connection on large power nets without the quadratic-tree cutoff', () => {
    const b = new BoardBuilder(), part = b.addPart({ name: 'J1' });
    for (let i = 0; i <= RATSNEST_MAX_PINS; i++) b.addPin({ part, x: i, y: i % 10, net: '+3V3' });
    const m = b.finish(source), result = ratsnest(m, [0], 'fan', { kind: 'pin', index: 0 });
    expect(result.skipped).toEqual([]);
    expect(result.segs.length / 4).toBe(RATSNEST_MAX_PINS);
    expect([...result.segs.slice(-4)]).toEqual([0, 0, RATSNEST_MAX_PINS, 0]);
    expect(ratsnest(m, [0]).skipped).toEqual([0]);
  });
  it('never draws electrical connections between pins marked no-connect', () => {
    const b = new BoardBuilder(), part = b.addPart({ name: 'J1' });
    b.addPin({ part, x: 1, y: 2, net: 'NC' }); b.addPin({ part, x: 3, y: 4, net: 'NC' });
    expect(ratsnest(b.finish(source), [0], 'fan', { kind: 'pin', index: 0 }).segs).toHaveLength(0);
  });
  it.each(['GND', 'AGND', 'DGND', 'GND_USB', 'VSS'])('leaves %s guides off for pads, vias and manual tree mode', (net) => {
    const b = new BoardBuilder(), part = b.addPart({ name: 'U1' });
    b.addPin({ part, x: 1, y: 1, net }); b.addPin({ part, x: 3, y: 1, net }); b.addVia(5, 1, 0.5, net);
    const m = b.finish(source);
    expect(ratsnest(m, [0], 'fan', { kind: 'pin', index: 0 }).segs).toHaveLength(0);
    expect(ratsnest(m, [0], 'fan', { kind: 'via', index: 0 }).segs).toHaveLength(0);
    expect(ratsnest(m, [0], 'tree').segs).toHaveLength(0);
  });
  it('shows guides without enabling manual net mode, clears stale lines and honors opt-out', () => {
    const viewer = new Viewer();
    viewer.model = circuit();
    let drawn: Float64Array | null = null;
    viewer.renderer = { setRatsnest: (s: Float64Array | null) => { drawn = s; } } as Renderer;
    viewer.highlight = { ...EMPTY_HIGHLIGHT, pin: 1, nets: [0] };
    viewer.updateRatsnest();
    expect(segments(drawn!)[0]).toEqual([50, 80, 10, 20]);
    viewer.highlight = { ...EMPTY_HIGHLIGHT, via: 0, nets: [0] };
    viewer.updateRatsnest();
    expect(segments(drawn!)[0]).toEqual([30, 60, 10, 20]);
    viewer.highlight = { ...EMPTY_HIGHLIGHT, pin: 3, nets: [] };
    viewer.updateRatsnest(); expect(drawn).toBeNull();
    viewer.highlight = { ...EMPTY_HIGHLIGHT, pin: 1, nets: [0] };
    viewer.autoPointConnections = false;
    viewer.updateRatsnest(); expect(drawn).toBeNull();
  });
});
