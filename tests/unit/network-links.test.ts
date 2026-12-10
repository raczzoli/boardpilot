import { describe, expect, it } from 'vitest';
import { BoardBuilder } from '../../src/model/builder';
import { networkLinks, resistanceOhms } from '../../src/model/network-links';
import { ratsnest } from '../../src/scene/ratsnest';
const source = { fileName: 'links', fileSize: 0, formatId: 'test', formatName: 'Test', variant: null, extraFiles: [] };
function circuit() {
  const b = new BoardBuilder();
  const add = (name: string, value: string, a: string, z: string, count = 2) => {
    const part = b.addPart({ name, value });
    for (let i = 0; i < count; i++) b.addPin({ part, x: b.partCount * 10 + i, y: i, net: i % 2 ? z : a, number: `${i + 1}` });
  };
  add('PF1', '', 'VIN', 'FUSED');
  add('PR1', '0R1', 'FUSED', 'VOUT', 4);
  add('PL1', '', 'VOUT', 'FILTERED');
  add('R2', '10K', 'VOUT', 'FEEDBACK');
  add('R3', '', 'VOUT', 'UNKNOWN');
  add('R4', '0', 'VOUT', 'GND');
  add('PD1', '', 'FILTERED', 'DIODE_OUT');
  return b.finish(source);
}
describe('network link expansion', () => {
  it('parses unambiguous resistor values without assuming unknown parts are shorts', () => {
    expect(['0R1', '4K7', '10k', '0.01Ω', '10m', '1M', '', 'DNP'].map(resistanceOhms)).toEqual([0.1, 4700, 10000, 0.01, 0.01, 1000000, null, null]);
  });
  it('obeys depth, crosses low-ohm shunts and excludes ground, unknowns and feedback resistors', () => {
    const m = circuit();
    const r = networkLinks(m, m.nets.name.indexOf('VIN'), { depth: 2, maxOhms: 1, diodes: false, shunts: true });
    expect(r.nets.map((n) => m.nets.name[n])).toEqual(['VIN', 'FUSED', 'VOUT']);
    expect(r.parts.map((p) => m.parts.name[p])).toEqual(['PF1', 'PR1']);
    expect(networkLinks(m, 0, { depth: 0, maxOhms: 1, diodes: false, shunts: true }).nets).toHaveLength(1);
  });
  it('includes diode topology only when explicitly selected', () => {
    const m = circuit(), start = m.nets.name.indexOf('FILTERED');
    const opts = { depth: 1, maxOhms: 1, diodes: false, shunts: true };
    expect(networkLinks(m, start, opts).nets.map((n) => m.nets.name[n])).not.toContain('DIODE_OUT');
    expect(networkLinks(m, start, { ...opts, diodes: true }).nets.map((n) => m.nets.name[n])).toContain('DIODE_OUT');
  });
  it('anchors fan connections at the selected pin and emits the same connectivity as a tree', () => {
    const m = circuit(), n = m.nets.name.indexOf('VOUT');
    const pin = m.nets.pinIndex[m.nets.pinStart[n] + 1];
    const fan = ratsnest(m, [n], 'fan', { kind: 'pin', index: pin }).segs;
    expect(fan.length).toBe(ratsnest(m, [n]).segs.length);
    for (let i = 0; i < fan.length; i += 4) expect([fan[i], fan[i + 1]]).toEqual([m.pins.x[pin], m.pins.y[pin]]);
  });
});
