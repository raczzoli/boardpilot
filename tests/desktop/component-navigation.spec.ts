import { test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import type { Viewer } from '../../src/app/viewer';
import type { SchematicDocument } from '../../src/schematic/pdf';
import type { WorkbenchState } from '../../src/workbench/state';
import { desktopPage, launchDesktop } from './fixtures';

type TestWindow = Window & {
  boardloupe: { viewer: Viewer; workbench: { get(): WorkbenchState }; toScreen(x: number, y: number): [number, number] };
  releasePdfIndex?: () => void;
};
const board = `(kicad_pcb (version 20221018) (generator pcbnew)
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal))
  ${['+19V', 'CHGR_EN', 'SMB_SCL', 'SMB_SDA', 'PPBUS', 'GND'].map((net, i) => `(net ${i + 1} "${net}")`).join('\n')}
  (footprint "QFN-6" (layer "F.Cu") (at 0 0)
    (fp_text reference "U7000" (at 0 0) (layer "F.SilkS"))
    (fp_text value "CHARGER123" (at 0 0) (layer "F.Fab"))
    (fp_rect (start -4 -4) (end 4 4) (layer "F.SilkS") (stroke (width 0.1) (type default)))
    ${['+19V', 'CHGR_EN', 'SMB_SCL', 'SMB_SDA', 'PPBUS', 'GND'].map((net, i) => `(pad "${i + 1}" smd rect (at ${i < 3 ? -4 : 4} ${(i % 3 - 1) * 2}) (size 1 1) (layers "F.Cu") (net ${i + 1} "${net}"))`).join('\n')}))`;

/** Original drawing: cover, component table, prose, block diagram, pin-level circuit. */
function schematic() {
  const text = (value: string, x: number, y: number, size = 10) => `BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm (${value}) Tj ET\n`;
  const circuit = [text('U7000', 300, 450, 12), text('CHARGER123', 300, 436, 8), text('QFN-6', 300, 425, 8), '280 290 150 180 re S\n'];
  for (const [i, name, net] of [[1, 'VIN', '+19V'], [2, 'ENABLE', 'CHGR_EN'], [3, 'SCL', 'SMB_SCL'], [4, 'SDA', 'SMB_SDA']] as const) {
    const y = 410 - i * 18;
    circuit.push(text(String(i), 270, y, 8), text(name, 285, y, 8), text(net, 190, y, 8), `180 ${y - 2} m 280 ${y - 2} l S\n`);
  }
  const contents = [text('Charger schematic', 200, 500, 20),
    text('REFERENCE DESIGNATOR', 280, 475) + text('DESCRIPTION', 420, 475) + text('U7000', 300, 450) + text('CHARGER123', 420, 450) + text('U7100', 300, 430) + text('U7200', 300, 410),
    text('Refer to U7000 for the charger circuit', 200, 400),
    text('U7000', 300, 450, 12) + text('Battery charger', 280, 470) + text('SMB_SCL', 220, 420, 8) + text('SMB_SDA', 220, 402, 8) + text('68', 400, 420, 8) + text('68', 400, 402, 8) + '270 385 130 100 re S\n',
    circuit.join('')];
  const objects = ['', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'], kids: number[] = [];
  for (const content of contents) {
    const page = objects.length + 1; kids.push(page);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 900 700] /Resources << /Font << /F1 3 0 R >> >> /Contents ${page + 1} 0 R >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${kids.map((n) => `${n} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((value, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${value}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf);
}

let app: ElectronApplication, page: Page;
const errors: string[] = [];
test.beforeEach(async () => {
  errors.length = 0;
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')), R89_TEST: '1', R89_DATA_DIR: await mkdtemp(path.join(os.tmpdir(), 'boardpilot-component-pdf-')) };
  delete env.ELECTRON_RUN_AS_NODE; delete env.R89_LIBRARY;
  app = await launchDesktop(env); page = await desktopPage(app);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.getByTestId('dropzone').waitFor();
  await page.locator('#bs-file-input').setInputFiles({ name: 'charger.kicad_pcb', mimeType: 'text/plain', buffer: Buffer.from(board) });
  await expect(page.getByTestId('inspector')).toBeVisible();
  await openPdf('charger.pdf');
  await expect(page.locator('.r89-pdf-status')).toContainText('5 pages indexed');
});
test.afterEach(async () => { await app?.close(); expect(errors).toEqual([]); });

async function openPdf(name: string) {
  await page.locator('#r89-pdf-input').setInputFiles({ name, mimeType: 'application/pdf', buffer: schematic() });
}
async function clickComponent(pin = false) {
  await expect.poll(() => page.evaluate(() => Math.abs((window as unknown as TestWindow).boardloupe.viewer.view.width - document.querySelector('[data-testid="board-canvas"]')!.getBoundingClientRect().width))).toBeLessThan(0.1);
  const point = await page.evaluate((pin) => {
    const api = (window as unknown as TestWindow).boardloupe, v = api.viewer, m = v.model!;
    const x = pin ? m.pins.x[0] : 0, y = pin ? m.pins.y[0] : 0;
    v.setView({ cx: x, cy: y, scale: 30 });
    return api.toScreen(x, y);
  }, pin);
  await page.getByTestId('board-canvas').click({ position: { x: point[0], y: point[1] } });
  await expect.poll(() => page.evaluate((pin) => {
    const h = (window as unknown as TestWindow).boardloupe.viewer.highlight;
    return pin ? h.pin : h.part;
  }, pin)).toBe(0);
}
async function go(number: number) {
  const input = page.getByRole('spinbutton', { name: 'PDF page', exact: true });
  await input.fill(String(number)); await input.press('Enter');
  await expect(input).toHaveValue(String(number));
}

test('board and pin clicks prefer the drawn circuit while manual occurrences stay accessible', async () => {
  await go(2);
  await clickComponent();
  const pageNumber = page.getByRole('spinbutton', { name: 'PDF page', exact: true });
  await expect(pageNumber).toHaveValue('5');
  await expect(page.locator('.page[data-page-number="5"] .r89-active-match')).toHaveText('U7000');
  await page.getByRole('button', { name: 'Search schematic', exact: true }).click();
  await expect(page.getByTestId('pdf-result-count')).toHaveText('4 / 4');
  await page.getByRole('combobox', { name: 'Schematic occurrences', exact: true }).selectOption('0');
  await expect(pageNumber).toHaveValue('2');
  const search = page.getByRole('textbox', { name: 'Search schematic', exact: true });
  await search.fill(''); await search.fill('U7000');
  await expect(pageNumber).toHaveValue('2');
  await page.keyboard.press('Escape');
  await clickComponent(true);
  await expect(pageNumber).toHaveValue('5');
  await go(2);
  await page.getByRole('button', { name: 'PDF options', exact: true }).click();
  await page.getByRole('button', { name: 'Disable linked navigation', exact: true }).click();
  await page.keyboard.press('Escape');
  await clickComponent();
  await expect(pageNumber).toHaveValue('2');
});

/** Hold page 3 at the PDF.js boundary so the table is indexed before the circuit. */
async function delayIndex() {
  await page.evaluate(() => {
    const api = window as unknown as TestWindow;
    const prototype = Object.getPrototypeOf(api.boardloupe.workbench.get().pdf!) as SchematicDocument;
    const original = prototype.index;
    prototype.index = async function(progress) {
      prototype.index = original;
      const gate = new Promise<void>((resolve) => { api.releasePdfIndex = resolve; });
      const document = this.document!, getPage = document.getPage.bind(document);
      document.getPage = async (number) => { if (number === 3) await gate; return getPage(number); };
      try { await original.call(this, progress); }
      finally { document.getPage = getPage; delete api.releasePdfIndex; }
    };
  });
  await openPdf('delayed-charger.pdf');
  await page.waitForFunction(() => { const s = (window as unknown as TestWindow).boardloupe.workbench.get(); return s.pdfName === 'delayed-charger.pdf' && s.indexed === 2; });
}
async function finishIndex() {
  await page.evaluate(() => (window as unknown as TestWindow).releasePdfIndex!());
  await expect(page.locator('.r89-pdf-status')).toContainText('5 pages indexed');
}

test('waits for the circuit during indexing and respects subsequent manual navigation', async () => {
  await clickComponent();
  await delayIndex();
  const pageNumber = page.getByRole('spinbutton', { name: 'PDF page', exact: true });
  await expect(pageNumber).toHaveValue('1');
  expect(await page.evaluate(() => (window as unknown as TestWindow).boardloupe.workbench.get().pendingPdfSearch)).toBe(true);
  await finishIndex();
  await expect(pageNumber).toHaveValue('5');
  await delayIndex();
  await go(2);
  await finishIndex();
  await expect(pageNumber).toHaveValue('2');
  await delayIndex();
  await page.getByRole('button', { name: 'Search schematic', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search schematic', exact: true }).fill('REFERENCE DESIGNATOR');
  await finishIndex();
  await expect(page.getByRole('textbox', { name: 'Search schematic', exact: true })).toHaveValue('REFERENCE DESIGNATOR');
  await expect(pageNumber).toHaveValue('2');
});
