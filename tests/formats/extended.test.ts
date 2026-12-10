import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { zipSync } from 'fflate';
import { parseFiles, DEFAULT_OPTIONS } from '../../src/formats/registry';
import { writeJob, zipOf, tgzOf } from '../helpers/odbpp-fixture';

for (const format of ['eagle', 'altium', 'easyeda-std', 'easyeda-pro', 'ipc2581', 'ipc356']) {
  const fixtures = JSON.parse(readFileSync(`fixtures/trace/${format}.json`, 'utf8')) as { id: string; name: string; text: string }[];
  describe(`${format} imports through the production registry`, () => {
    for (const fixture of fixtures) it(fixture.id, () => {
      const result = parseFiles([{ name: fixture.name, bytes: new TextEncoder().encode(fixture.text) }], DEFAULT_OPTIONS);
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      const m = result.model!;
      expect(m.source.formatId).toBe(format);
      expect(m.parts.count).toBeGreaterThan(0);
      if (format === 'easyeda-pro') expect(m.diagnostics.some((d) => d.message.includes('bare .epcb'))).toBe(true);
      else expect(m.pins.count).toBeGreaterThan(0);
      expect(m.units).toMatchObject({ unit: 'mm', toMm: 1 });
      expect([...m.pins.x, ...m.pins.y].every(Number.isFinite)).toBe(true);
      for (let pin = 0; pin < m.pins.count; pin++) {
        expect(m.pins.part[pin]).toBeLessThan(m.parts.count);
        expect(m.pins.net[pin]).toBeLessThan(m.nets.count);
      }
    });
  });
}

it('retains the footprint libraries when opening an EasyEDA Pro archive', () => {
  const files: Record<string, Uint8Array> = { 'project.json': readFileSync('fixtures/trace/easyeda-project/project.json') };
  for (const dir of ['PCB', 'FOOTPRINT']) for (const name of readdirSync(`fixtures/trace/easyeda-project/${dir}`)) files[`${dir}/${name}`] = readFileSync(`fixtures/trace/easyeda-project/${dir}/${name}`);
  const result = parseFiles([{ name: 'project.epro', bytes: zipSync(files) }], DEFAULT_OPTIONS);
  expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
  expect(result.model!.source.formatId).toBe('easyeda-pro');
  expect(result.model!.pins.count).toBeGreaterThan(0);
  expect(result.model!.nets.count).toBeGreaterThan(0);
});

for (const [name, bytes] of [['design.zip', zipOf(writeJob())], ['design.tgz', tgzOf(writeJob())]] as const) it(`reads ODB++ ${name} without discarding the project structure`, () => {
  const result = parseFiles([{ name, bytes }], DEFAULT_OPTIONS);
  expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
  expect(result.model!.source.formatId).toBe('odbpp');
  expect(result.model!.parts.count).toBeGreaterThan(1);
  expect(result.model!.pins.count).toBeGreaterThan(5);
  expect(result.model!.nets.name).toContain('GND');
  expect([...result.model!.parts.side]).toContain(2);
});

for (const name of ['golden.hyp', 'kicad-style.hyp']) it(`reads HyperLynx ${name}`, () => {
  const result = parseFiles([{ name, bytes: readFileSync(`fixtures/trace/hyperlynx/${name}`) }], DEFAULT_OPTIONS);
  expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
  expect(result.model!.source.formatId).toBe('hyperlynx');
  expect(result.model!.parts.count).toBeGreaterThan(0);
  expect(result.model!.nets.count).toBeGreaterThan(0);
});

it('preserves Altium millimetres, sides, pad rotation and connectivity', () => {
  const fixtures = JSON.parse(readFileSync('fixtures/trace/altium.json', 'utf8'));
  const r = parseFiles([{ name: fixtures[0].name, bytes: new TextEncoder().encode(fixtures[0].text) }], DEFAULT_OPTIONS).model!;
  const u = r.parts.name.indexOf('U1'), bottom = r.parts.name.indexOf('R1');
  expect(r.parts.side[u]).toBe(1);
  expect(r.parts.side[bottom]).toBe(2);
  expect(r.parts.x[u]).toBeCloseTo(25.4);
  expect(r.parts.y[u]).toBeCloseTo(50.8);
  const pad = r.pins.number.findIndex((n, i) => n === '1' && r.pins.part[i] === u);
  expect(r.nets.name[r.pins.net[pad]]).toBe('VCC');
  expect(r.pins.x[pad]).toBeCloseTo(24.13);
  expect(r.pins.side[pad]).toBe(3);
});
