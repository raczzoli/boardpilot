import { createCipheriv, createDecipheriv } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { XZZ_TEST_KEY } from '../../tools/fixtures/writers';
import { file, parse, parseBytes } from '../helpers/load';

// Original fixed ciphertext generated once using OpenSSL, independently of the
// production DES implementation and key constant. No vendor board is included.
const fixture = 'fixtures/synthetic/xzz-default-key.pcb';
const publicKey = Buffer.from('dcfc12ac00000000', 'hex');
const tripleKey = Buffer.concat([publicKey, publicKey, publicKey]);

// Triple DES with identical keys is equivalent to DES.
function cipher(bytes: Uint8Array, decrypt: boolean): Buffer {
  const operation = decrypt ? createDecipheriv('des-ede3', tripleKey, null) : createCipheriv('des-ede3', tripleKey, null);
  operation.setAutoPadding(false);
  return Buffer.concat([operation.update(bytes), operation.final()]);
}

function componentOffsets(bytes: Buffer): number[] {
  const main = bytes.readUInt32LE(0x20) + 0x20;
  const end = main + 4 + bytes.readUInt32LE(main), offsets: number[] = [];
  for (let at = main + 4; at < end; at += 5 + bytes.readUInt32LE(at + 1)) if (bytes[at] === 7) offsets.push(at);
  return offsets;
}

describe('automatic XZZ opening', () => {
  test('fixed ciphertext opens without a session key and retains pins, nets, outline and copper', () => {
    const result = parse(fixture);
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    const board = result.model!;
    expect(board.source).toMatchObject({ formatId: 'xzz', variant: 'plain' });
    expect(board.parts.count).toBe(2);
    expect(board.pins.count).toBe(4);
    expect(board.nets.count).toBe(2);
    expect(board.traces.count).toBe(1);
    expect(board.vias.count).toBe(1);
    expect(board.outline.source).toBe('file');
    const u1 = board.parts.name.indexOf('U1');
    const first = board.pins.number.findIndex((number, pin) => board.pins.part[pin] === u1 && number === '1');
    expect(board.pins.x[first]).toBe(10);
    expect(board.pins.y[first]).toBe(20);
    expect(board.nets.name[board.pins.net[first]]).toBe('GND');
  });

  test('XOR-masked files use the same automatic decryption', () => {
    const bytes = file(fixture).bytes.map(byte => byte ^ 0x5a);
    const result = parseBytes('masked.pcb', bytes);
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.model!.source.variant).toBe('xor-masked');
    expect(result.model!.parts.count).toBe(2);
    expect(result.model!.pins.count).toBe(4);
  });

  test('an explicit user key overrides the default and still opens custom-key files', () => {
    const wrong = parse(fixture, { xzzKey: XZZ_TEST_KEY });
    expect(wrong.ok).toBe(false);
    expect(wrong.diagnostics[0].code).toBe('key-wrong');
    expect(parse('fixtures/synthetic/glasgow-testkey.pcb', { xzzKey: XZZ_TEST_KEY }).ok).toBe(true);
  });

  test('a different key retains the manual-key flow instead of a generic bounds error', () => {
    const result = parse('fixtures/synthetic/glasgow-testkey.pcb');
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0].code).toBe('key-required');
    expect(result.diagnostics[0].message).toContain('built-in key');
  });

  test.each(['not a key', 'DCFC12AC00000001'])('rejects invalid explicit key %s', key => {
    const result = parse(fixture, { xzzKey: key });
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0].code).toBe('key-invalid');
  });

  test('already-readable component records are not decrypted a second time', () => {
    const bytes = Buffer.from(file(fixture).bytes);
    for (const at of componentOffsets(bytes)) {
      const start = at + 5, end = start + bytes.readUInt32LE(at + 1);
      bytes.set(cipher(bytes.subarray(start, end), true), start);
    }
    const result = parseBytes('plaintext.pcb', bytes);
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    expect(result.model!.parts.count).toBe(2);
    expect(result.model!.pins.count).toBe(4);
  });

  test('partial DES blocks are reported as damaged records, not missing keys', () => {
    const bytes = Buffer.from(file(fixture).bytes), at = componentOffsets(bytes)[0];
    bytes.writeUInt32LE(bytes.readUInt32LE(at + 1) - 1, at + 1);
    const result = parseBytes('damaged.pcb', bytes);
    expect(result.ok).toBe(false);
    expect(result.diagnostics[0].code).toBe('parse-failed');
    expect(result.diagnostics[0].message).toContain('Damaged XZZ component record');
  });

  test('a decrypted pin block cannot extend beyond its component record', () => {
    const bytes = Buffer.from(file(fixture).bytes), at = componentOffsets(bytes)[0], start = at + 5;
    const plain = cipher(bytes.subarray(start, start + bytes.readUInt32LE(at + 1)), true);
    const label = 26 + plain.readUInt32LE(22), pin = label + 35 + plain.readUInt32LE(label + 31);
    plain.writeUInt32LE(0xffffffff, pin + 1);
    bytes.set(cipher(plain, false), start);
    const result = parseBytes('damaged-pin.pcb', bytes);
    expect(result.ok).toBe(false);
    expect(result.model).toBeUndefined();
    expect(result.diagnostics[0].code).not.toBe('key-required');
  });
});
