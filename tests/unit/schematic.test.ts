import { describe, expect, it } from 'vitest';
import { BoardReferences, exactRanges } from '../../src/schematic/matching';
import { parse } from '../helpers/load';

describe('Schematic reference matching', () => {
  it('does not navigate from a short reference to a longer component name', () => {
    expect(exactRanges('R10 R100 R1000 R10A', 'R10')).toHaveLength(1);
    expect(exactRanges('U100', 'U1')).toEqual([]);
  });
  it('keeps polarity and punctuation significant on electrical nets', () => {
    expect(exactRanges('USB_D+ USB_D- USB_D', 'USB_D+')).toHaveLength(1);
    expect(exactRanges('PP3V3_S0 PP3V3_S0SW', 'pp3v3_s0')).toHaveLength(1);
    expect(exactRanges('+3V3, +3V3_AUX', '+3V3')).toHaveLength(1);
  });
  it('returns all repeated occurrences and normalizes case', () => {
    expect(exactRanges('R100 / r100; (R100)', 'R100')).toHaveLength(3);
  });
  it('resolves actual parts and nets, and offers alternatives for ambiguous PDF labels', () => {
    const result = parse('fixtures/real/glasgow/glasgow-kicad-boardview.brd');
    const model = result.model!;
    const lookup = new BoardReferences(model);
    const refs = model.parts.name.filter((n) => /^[RCU]\d+$/.test(n)).slice(0, 2);
    expect(lookup.resolve(refs[0].toLowerCase())).toContainEqual({ kind: 'part', name: refs[0], index: model.parts.name.indexOf(refs[0]) });
    expect(lookup.resolve(refs.join(','))).toHaveLength(2);
    expect(lookup.resolve('definitely-not-on-the-board')).toEqual([]);
  });
});
