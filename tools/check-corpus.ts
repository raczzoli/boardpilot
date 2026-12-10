import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_OPTIONS, parseFiles } from '../src/formats/registry';
import type { InputFile } from '../src/formats/types';

const root = process.argv[2];
if (!root) throw new Error('Usage: npm run test:corpus -- <local-library-folder>');
const extensions = new Set(['.brd', '.cad', '.bdv', '.bvr', '.fz', '.tvw', '.asc', '.kicad_pcb', '.pcb', '.neu', '.gcd']);
const paths: string[] = [];
async function walk(dir: string) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === '__MACOSX' || entry.isSymbolicLink()) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(p);
    else if (extensions.has(path.extname(p).toLowerCase()) && (!/\.asc$/i.test(p) || /^parts\.asc$/i.test(entry.name))) paths.push(p);
  }
}
await walk(path.resolve(root));
const report = [];
for (const p of paths) {
  const files: InputFile[] = [{ name: path.basename(p), bytes: new Uint8Array(await readFile(p)) }];
  if (/\.asc$/i.test(p)) {
    for (const name of await readdir(path.dirname(p))) if (/^(format|pins|nets|nails)\.asc$/i.test(name)) files.push({ name, bytes: new Uint8Array(await readFile(path.join(path.dirname(p), name))) });
  }
  const start = performance.now();
  const result = parseFiles(files, DEFAULT_OPTIONS);
  const m = result.model;
  const row = { path: p, ok: result.ok, format: m?.source.formatId, parts: m?.parts.count, pins: m?.pins.count, nets: m?.nets.count, traces: m?.traces.count, ms: Math.round(performance.now() - start), diagnostics: result.diagnostics, modelDiagnostics: m?.diagnostics };
  report.push(row);
  console.log(JSON.stringify({ file: path.relative(root, p), ok: row.ok, format: row.format, parts: row.parts, pins: row.pins, nets: row.nets, ms: row.ms, error: result.ok ? undefined : result.diagnostics }));
}
await mkdir('.local', { recursive: true });
await writeFile('.local/corpus-report.json', JSON.stringify(report, null, 2));
console.log(`Parsed ${report.filter((r) => r.ok).length}/${report.length} boards. Local report: .local/corpus-report.json`);
if (report.some((r) => !r.ok)) process.exitCode = 1;
