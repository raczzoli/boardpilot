import { test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtemp, realpath, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { OpenDialogOptions } from 'electron';
import type { AppState } from '../../src/app/store';
import type { WorkbenchState } from '../../src/workbench/state';
import { desktopPage, launchDesktop, simpleSchematic } from './fixtures';

const boardPath = path.resolve('fixtures/real/glasgow/glasgow-kicad-boardview.brd');
let app: ElectronApplication, page: Page, pdfPath: string, env: Record<string, string>;
const errors: string[] = [];
type PickerGlobal = typeof globalThis & { r89PickerOptions?: OpenDialogOptions };

async function launch() {
  app = await launchDesktop(env);
  page = await desktopPage(app);
  page.on('pageerror', (e) => errors.push(e.message));
  await expect(page.getByTestId('dropzone')).toBeVisible();
}
test.beforeEach(async () => {
  errors.length = 0;
  // Match Electron's canonical paths, including Windows short paths and macOS /private.
  const data = await realpath(await mkdtemp(path.join(os.tmpdir(), 'r89-picker-')));
  pdfPath = path.join(data, 'schematic.PDF');
  await writeFile(pdfPath, simpleSchematic());
  env = { ...Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => typeof e[1] === 'string')), R89_TEST: '1', R89_DATA_DIR: data };
  delete env.ELECTRON_RUN_AS_NODE; delete env.R89_LIBRARY;
  await launch();
});
test.afterEach(async () => { await app?.close(); expect(errors).toEqual([]); });

async function pick(files: string[], trigger: 'browse' | 'toolbar' | 'shortcut' = 'toolbar') {
  await app.evaluate(({ dialog }, files) => {
    const original = dialog.showOpenDialog;
    delete (globalThis as PickerGlobal).r89PickerOptions;
    dialog.showOpenDialog = (async (...args: unknown[]) => {
      dialog.showOpenDialog = original;
      (globalThis as PickerGlobal).r89PickerOptions = args[args.length - 1] as OpenDialogOptions;
      return { canceled: files.length === 0, filePaths: files };
    }) as typeof dialog.showOpenDialog;
  }, files);
  if (trigger === 'browse') await page.getByRole('button', { name: /Browse files/ }).click();
  else if (trigger === 'shortcut') await page.keyboard.press('ControlOrMeta+o');
  else await page.getByRole('button', { name: 'Open boardview or schematic', exact: true }).click();
  await expect.poll(() => app.evaluate(() => (globalThis as PickerGlobal).r89PickerOptions?.properties)).toEqual(expect.arrayContaining(['openFile', 'multiSelections']));
  const options = await app.evaluate(() => (globalThis as PickerGlobal).r89PickerOptions!);
  expect(options.filters![0].extensions).toEqual(expect.arrayContaining(['pdf', 'brd', 'asc', 'fz', 'zip']));
}
async function state() {
  return page.evaluate(() => {
    const app = (window as unknown as { boardloupe: { store: { get(): AppState }; workbench: { get(): WorkbenchState } } }).boardloupe;
    const board = app.store.get().board, s = app.workbench.get();
    return { boardId: s.boardId, boardPath: s.boardPath, pdfPath: s.pdfPath, pdfName: s.pdfName, savedPdf: s.workspace?.pdfPath,
      files: board?.files.map((f) => f.name).sort(), parts: board?.model.parts.count, pins: board?.model.pins.count, format: board?.model.source.formatId,
      persistence: s.persistence, split: s.split };
  });
}
async function ready() {
  await expect(page.getByTestId('inspector')).toBeVisible();
  await expect.poll(async () => (await state()).boardId).toMatch(/^[a-f0-9]{64}$/);
  await expect.poll(async () => (await state()).persistence).toBe('saved');
}
async function pdfReady() {
  await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
  await expect(page.locator('.textLayer [data-reference]').filter({ hasText: /^U1$/ }).first()).toBeVisible();
  await expect.poll(async () => (await state()).persistence).toBe('saved');
}

test('Browse opens a board/PDF pair and preserves its association and repair notes across restart', async () => {
  // PDF first exercises separation before parsing and the correct board identity.
  await pick([pdfPath, boardPath], 'browse');
  await ready(); await pdfReady();
  const paired = await state();
  expect(paired).toMatchObject({ boardPath, pdfPath, savedPdf: pdfPath, split: true, files: [path.basename(boardPath)] });
  await page.locator('.textLayer [data-reference]').filter({ hasText: /^U1$/ }).first().click();
  await expect(page.getByTestId('inspector')).toContainText('U1');
  const recent = await page.evaluate(() => window.r89!.recent());
  expect(recent.map((f) => f.path)).toEqual([boardPath]);
  await pick([]);
  expect(await state()).toEqual(paired);

  await page.getByRole('button', { name: /Notes & measurements/ }).click();
  await page.getByRole('textbox', { name: 'Repair note', exact: true }).fill('Supply rail checked; recheck after the next power cycle.');
  await page.getByRole('textbox', { name: 'voltage', exact: true }).fill('3.30');
  await page.getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Saved locally');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await app.close(); await launch();
  await pick([boardPath], 'shortcut');
  await ready();
  expect(await state()).toMatchObject({ boardId: paired.boardId, boardPath, split: false, savedPdf: pdfPath });
  await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
  await page.getByRole('button', { name: /Notes & measurements/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Supply rail checked; recheck after the next power cycle.');
  await expect(page.getByRole('dialog')).toContainText('Voltage: 3.30 V');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Board + schematic', exact: true }).click();
  await pdfReady();
  expect((await state()).pdfPath).toBe(pdfPath);

  // The same files keep the same board ID and indexed-page text. Wait for the
  // replacement PDF instance before opening a menu in its newly mounted pane.
  const previousPdf = await page.evaluateHandle(() => (window as unknown as { boardloupe: { workbench: { get(): WorkbenchState } } }).boardloupe.workbench.get().pdf);
  await pick([boardPath, pdfPath]);
  await page.waitForFunction((previous) => {
    const pdf = (window as unknown as { boardloupe: { workbench: { get(): WorkbenchState } } }).boardloupe.workbench.get().pdf;
    return pdf !== null && pdf !== previous;
  }, previousPdf);
  await previousPdf.dispose();
  await ready(); await pdfReady();
  expect((await state()).boardId).toBe(paired.boardId);
  await page.getByRole('button', { name: 'PDF options', exact: true }).click();
  await page.getByRole('button', { name: 'Unlink PDF', exact: true }).click();
  await pick([pdfPath]);
  await pdfReady();
  expect(await state()).toMatchObject({ boardId: paired.boardId, pdfPath, savedPdf: pdfPath, split: true });
});

test('PDF-only Browse and an ASC selection retain the schematic and deduplicate companion files', async () => {
  await pick([pdfPath], 'browse');
  await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
  expect(await state()).toMatchObject({ boardId: '', pdfPath, split: true });
  expect(await page.evaluate(() => window.r89!.recent())).toEqual([]);
  const pins = path.resolve('fixtures/synthetic/asc/pins.asc');
  const format = path.resolve('fixtures/synthetic/asc/format.asc');
  await pick([pins, format]);
  await ready(); await pdfReady();
  const partial = await state();
  expect(partial).toMatchObject({ files: ['format.asc', 'nails.asc', 'pins.asc'], format: 'asc', savedPdf: pdfPath });
  expect(partial.pins).toBeGreaterThan(0);
  const nails = path.resolve('fixtures/synthetic/asc/nails.asc');
  await pick([pdfPath, format, pins, nails]);
  await ready(); await pdfReady();
  expect(await state()).toMatchObject({ boardId: partial.boardId, files: partial.files, parts: partial.parts, pins: partial.pins, pdfPath });
});

for (const [format, fixture] of [['FZ', 'glasgow-rc6-testkey.fz'], ['XZZ', 'glasgow-testkey.pcb']]) test(`a pair with a custom-key ${format} board waits for its key and opens both files after retry`, async () => {
  await pick([boardPath], 'browse'); await ready();
  const old = await state();
  const encrypted = path.resolve('fixtures/synthetic', fixture);
  await pick([encrypted, pdfPath]);
  await expect(page.getByTestId('error-message')).toContainText(/encrypted|key/i);
  await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
  expect(await state()).toMatchObject({ boardId: old.boardId, savedPdf: '', split: false });
  await page.getByRole('button', { name: 'Enter key', exact: true }).click();
  await page.getByTestId('ks-import-input').setInputFiles('fixtures/synthetic/test-keys.json');
  await expect(page.getByTestId('error-message')).toHaveCount(0);
  await expect(page.getByTestId('file-name')).toHaveText(path.basename(encrypted));
  await ready(); await pdfReady();
  expect(await state()).toMatchObject({ boardPath: encrypted, pdfPath, savedPdf: pdfPath, split: true });
});

for (const [format, fixture] of [['fz', 'fz-default-key.fz'], ['xzz', 'xzz-default-key.pcb']]) test(`a standard ${format.toUpperCase()}/PDF pair opens automatically without storing a user key, including after restart`, async () => {
  const standardBoard = path.resolve('fixtures/synthetic', fixture);
  await pick([pdfPath, standardBoard], 'browse');
  await ready(); await pdfReady();
  await expect(page.getByTestId('error-message')).toHaveCount(0);
  expect(await state()).toMatchObject({ boardPath: standardBoard, format, parts: 2, pins: 4, pdfPath, split: true });
  const keys = () => page.evaluate(() => (window as unknown as { boardloupe: { store: { get(): AppState } } }).boardloupe.store.get().keys);
  expect(await keys()).toEqual({});
  expect(await page.evaluate(() => localStorage.getItem('boardloupe.keystore.v1'))).toBeNull();

  await app.close(); await launch();
  await pick([standardBoard], 'shortcut'); await ready();
  await expect(page.getByTestId('error-message')).toHaveCount(0);
  expect(await state()).toMatchObject({ format, parts: 2, pins: 4, split: false, savedPdf: pdfPath });
  expect(await keys()).toEqual({});
});

for (const format of ['fz', 'xzz']) test.describe(`private ${format.toUpperCase()} fixture`, () => {
  const localFile = process.env[`R89_${format.toUpperCase()}_FILE`];
  test.skip(!localFile, `Set R89_${format.toUpperCase()}_FILE to a private board for local validation.`);
  test(`a local standard ${format.toUpperCase()} opens automatically with a fresh profile`, async () => {
    await pick([localFile!], 'browse'); await ready();
    await expect(page.getByTestId('error-message')).toHaveCount(0);
    const result = await state();
    expect(result.format).toBe(format);
    expect(result.parts).toBeGreaterThan(0);
    expect(result.pins).toBeGreaterThan(0);
    await test.info().attach(`local-${format}-counts`, { body: JSON.stringify({ parts: result.parts, pins: result.pins }), contentType: 'application/json' });
    if (format === 'xzz') await page.screenshot({ path: test.info().outputPath('local-xzz.png') });
  });
});
