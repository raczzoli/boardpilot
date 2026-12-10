import { describe, expect, test } from 'vitest';
import { FZ_KEY_PARITY } from '../../src/formats/fz';
import { testKey44 } from '../../tools/fixtures/writers';
import { file, parse, parseBytes } from '../helpers/load';

// Original two-part fixture, compressed with Node zlib and encrypted once with
// TRACE's independent rc6Feedback implementation and the published ASUS key.
// The fixed ciphertext catches accidental changes to the production default.
const fixture = 'fixtures/synthetic/fz-default-key.fz';

describe('automatic ASUS FZ decryption', () => {
  test('opens fixed ciphertext without a session key and retains geometry and connectivity', () => {
    const result = parse(fixture);
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    const board = result.model!;
    expect(board.source).toMatchObject({ formatId: 'fz', variant: 'RC6 encrypted' });
    expect(board.units).toMatchObject({ unit: 'mm', toMm: 1 });
    expect(board.parts.count).toBe(2);
    expect(board.pins.count).toBe(4);
    expect(board.nets.count).toBe(2);
    const u1 = board.parts.name.indexOf('U1'), r1 = board.parts.name.indexOf('R1');
    expect(board.parts.side[u1]).toBe(1);
    expect(board.parts.side[r1]).toBe(2);
    const first = board.pins.number.findIndex((number, pin) => board.pins.part[pin] === u1 && number === '1');
    expect(board.pins.x[first]).toBe(10);
    expect(board.pins.y[first]).toBe(20);
    expect(board.nets.name[board.pins.net[first]]).toBe('GND');
    for (const net of ['GND', 'VCC']) {
      const index = board.nets.name.indexOf(net);
      expect(board.nets.pinStart[index + 1] - board.nets.pinStart[index]).toBe(2);
    }
  });

  test('an explicit session key takes precedence over the built-in key', () => {
    const wrongKey = testKey44(FZ_KEY_PARITY, 777);
    const result = parse(fixture, { fzKey: wrongKey });
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0].code).toBe('key-wrong');
  });

  test('the FZ default is never used for CAE', () => {
    const result = parseBytes('board.cae', file(fixture).bytes);
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0].code).toBe('key-required');
  });

  test('files using another key keep the manual-key flow and explain the failed default', () => {
    const result = parse('fixtures/synthetic/glasgow-rc6-testkey.fz');
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0]).toMatchObject({ code: 'key-required' });
    expect(result.diagnostics[0].message).toContain('built-in key');
  });

  test('a valid decrypted header does not bypass parsing invalid compressed data', () => {
    const damaged = file(fixture).bytes.slice(0, 40);
    const result = parseBytes('truncated.fz', damaged);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.some((d) => d.code === 'key-required')).toBe(false);
  });
});
