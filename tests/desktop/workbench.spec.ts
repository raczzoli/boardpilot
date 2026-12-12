import { test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { desktopPage, launchDesktop, simpleSchematic } from './fixtures';

const corpus = process.env.R89_CORPUS;
let application: ElectronApplication;
let page: Page;
let launchEnv: Record<string, string>;
const errors: string[] = [];
test.describe.configure({ mode: 'serial' });

async function launch() {
  application = await launchDesktop(launchEnv);
  page = await desktopPage(application);
  page.on('pageerror', (error) => { errors.push(error.message); console.log('Page error:', error.stack); });
  await expect(page.getByRole('toolbar', { name: 'Main toolbar' })).toBeVisible();
}

test.beforeAll(async () => {
  const data = await mkdtemp(path.join(os.tmpdir(), 'r89-test-'));
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')), R89_TEST: '1', R89_DATA_DIR: data, ...(corpus ? { R89_LIBRARY: corpus } : {}) };
  delete env.ELECTRON_RUN_AS_NODE;
  launchEnv = env;
  await launch();
  if (process.env.R89_EXECUTABLE && corpus) {
    await application.evaluate(({ dialog }, folder) => {
      const original = dialog.showOpenDialog;
      dialog.showOpenDialog = (async () => { dialog.showOpenDialog = original; return { canceled: false, filePaths: [folder] }; }) as typeof dialog.showOpenDialog;
    }, corpus);
    await page.evaluate(() => window.r89!.scanLibrary());
  }
  page.on('console', (message) => { if (message.type() === 'error') console.log('renderer:', message.text().slice(0, 1000)); });
  await expect(page.getByRole('toolbar', { name: 'Main toolbar' })).toBeVisible();
});
test.afterAll(async () => { await application?.close(); });

test('desktop shell isolates filesystem, opens a real board and finds a component', async () => {
  await expect(page.getByRole('button', { name: 'Library', exact: true })).toBeVisible();
  expect(await page.evaluate(() => typeof (window as unknown as { require?: unknown }).require)).toBe('undefined');
  expect(await application.evaluate(({ app }) => app.commandLine.hasSwitch('no-sandbox'))).toBe(false);
  await page.locator('#bs-file-input').setInputFiles('fixtures/real/glasgow/glasgow-kicad-boardview.brd');
  await expect(page.getByTestId('inspector')).toBeVisible();
  await page.locator('#bs-search').fill('U1');
  await expect(page.getByRole('listbox', { name: 'Search results' }).getByRole('option').first()).toBeVisible();
  await page.getByRole('listbox', { name: 'Search results' }).getByRole('option').first().click();
  await expect(page.getByTestId('inspector')).toContainText('U1');
  await expect(page.getByRole('button', { name: 'Notes & measurements' })).toBeEnabled();
  const unselected = path.join(await mkdtemp(path.join(os.tmpdir(), 'boardpilot-unselected-')), 'unselected.pdf');
  await writeFile(unselected, simpleSchematic());
  const blocked = await page.evaluate(async (file) => { try { await window.r89!.readPdf(file); return false; } catch { return true; } }, unselected);
  expect(blocked).toBe(true);
  await page.getByRole('button', { name: 'Both sides', exact: true }).click();
  await expect(page.getByTestId('secondary-board-canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Both sides', exact: true }).click();
});

test('real board and PDF support navigation in both directions and durable notes', async () => {
  test.skip(!corpus, 'Set R89_CORPUS to the private local library to run paired-file checks.');
  const folder = path.join(corpus!, 'APPLE', '820-01041-A');
  const names = await readdir(folder);
  const board = path.join(folder, names.find((name) => name.endsWith('.brd'))!);
  const pdf = path.join(folder, names.find((name) => name.endsWith('.pdf'))!);
  const data = await page.evaluate(async (file) => window.r89!.openLibrary(file), board);
  expect('files' in data).toBe(true);
  // Open through the actual library UI.
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search library' }).count().then(async (n) => {
    if (!n) await page.getByRole('textbox', { name: 'Search library' }).fill('820-01041 brd');
  });
  await page.getByRole('listitem').filter({ hasText: '820-01041' }).first().click();
  await expect(page.getByTestId('inspector')).toBeVisible();
  await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
  await application.evaluate(({ dialog }, file) => {
    const original = dialog.showOpenDialog;
    dialog.showOpenDialog = (async () => { dialog.showOpenDialog = original; return { canceled: false, filePaths: [file] }; }) as typeof dialog.showOpenDialog;
  }, pdf);
  await page.getByRole('button', { name: 'Link PDF', exact: true }).click();
  await expect(page.locator('.r89-pdf-status')).toContainText('131 pages indexed', { timeout: 60000 });
  await page.getByRole('button', { name: 'Search schematic', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search schematic' }).fill('U9500');
  await expect(page.getByTestId('pdf-result-count')).not.toHaveText('No matches');
  const ref = 'U9500';
  await expect(page.locator('.textLayer [data-reference]').filter({ hasText: /^U9500$/ }).first()).toBeVisible();
  console.log('Linked PDF:', path.basename(pdf), 'reference:', ref);
  expect(ref).not.toBe('');
  await page.locator('.textLayer [data-reference]').filter({ hasText: new RegExp('^' + ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).first().click({ force: true });
  await expect(page.getByTestId('inspector')).toContainText(ref.trim());
  await page.locator('#bs-search').fill(ref.trim());
  await page.getByRole('listbox', { name: 'Search results' }).getByRole('option').first().click();
  await expect(page.getByRole('textbox', { name: 'Search schematic' })).toHaveValue(ref.trim());
  await expect(page.getByTestId('pdf-result-count')).not.toHaveText('No matches');
  await page.getByRole('button', { name: 'Notes & measurements' }).click();
  await page.getByRole('textbox', { name: 'Repair note' }).fill('Paired board/PDF navigation verified locally.');
  await page.getByRole('textbox', { name: 'voltage', exact: true }).fill('3.3');
  await page.getByRole('button', { name: 'Save record', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Saved locally');
  await expect(page.getByRole('dialog')).toContainText('Paired board/PDF navigation verified locally.');
  await page.keyboard.press('Escape');
  if (!process.env.R89_EXECUTABLE) await page.screenshot({ path: '.local/workbench.png', fullPage: true });
});

test('indexes the real PDF library and finds exact references across schematics', async () => {
  test.skip(!corpus, 'Requires the private local library.');
  test.setTimeout(240000);
  await page.getByRole('button', { name: 'Part finder', exact: true }).click();
  await page.getByRole('button', { name: 'Index schematics', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Index schematics', exact: true })).toBeEnabled({ timeout: 210000 });
  const indexed = await page.evaluate(() => window.r89!.pdfIndexFiles());
  console.log('PDF library indexed:', indexed.filter((f) => f.indexedPages > 0).length, '/', indexed.length);
  expect(indexed.filter((f) => f.indexedPages > 0).length).toBeGreaterThan(15);
  await page.getByRole('textbox', { name: 'Search all schematics' }).fill('U9500');
  await expect(page.locator('.r89-library-row').first()).toBeVisible();
  await page.locator('.r89-library-row').filter({ hasText: '820-01041' }).first().click();
  await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 60000 });
  await page.getByRole('button', { name: 'Search schematic', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Search schematic' })).toHaveValue('U9500');
});

test('restores notes and opens the saved PDF only on request after restart', async () => {
  test.skip(!corpus, 'Requires the private local library.');
  await application.close();
  await launch();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search library' }).fill('820-01041 brd');
  await page.getByRole('listitem').filter({ hasText: '820-01041' }).first().click();
  await expect(page.getByRole('button', { name: /Notes & measurements/ })).toBeEnabled();
  await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
  await page.getByRole('button', { name: 'Board + schematic', exact: true }).click();
  await expect(page.locator('.r89-pdf-status')).toContainText('131 pages indexed', { timeout: 60000 });
  await page.getByRole('button', { name: /Notes & measurements/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Paired board/PDF navigation verified locally.');
  await expect(page.getByRole('dialog')).toContainText('Voltage: 3.3 V');
  await page.getByRole('button', { name: 'Delete note for U9500' }).click();
  await page.getByRole('button', { name: 'Undo deletion of U9500' }).click();
  await expect(page.getByRole('dialog')).toContainText('Paired board/PDF navigation verified locally.');
  await page.keyboard.press('Escape');
});

test('network-link controls and board photographs work in the desktop workspace', async () => {
  // A native dialog is replaced for this one controlled fixture selection only.
  await application.evaluate(({ dialog }, file) => {
    const original = dialog.showOpenDialog;
    dialog.showOpenDialog = (async () => { dialog.showOpenDialog = original; return { canceled: false, filePaths: [file] }; }) as typeof dialog.showOpenDialog;
  }, path.resolve('assets/icon.png'));
  await page.getByRole('button', { name: 'Board photos', exact: true }).click();
  await page.getByRole('button', { name: 'Choose photograph' }).click();
  await expect(page.getByRole('slider', { name: 'Photograph opacity' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Mirror photograph' }).check();
  await page.getByRole('checkbox', { name: 'Show photograph' }).uncheck();
  await page.getByRole('checkbox', { name: 'Show photograph' }).check();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Network links', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Link depth' }).fill('3');
  await page.getByRole('combobox', { name: 'Connection lines' }).selectOption('fan');
  await page.getByRole('button', { name: 'Highlight linked networks' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: 'Board photos', exact: true }).click();
  await page.getByRole('button', { name: 'Remove photograph' }).click();
  await expect(page.getByRole('slider', { name: 'Photograph opacity' })).not.toBeVisible();
  await page.keyboard.press('Escape');
});

test('a PDF supports wrong-password retry and indexing after local unlock', async () => {
  const folder = path.resolve('fixtures/synthetic');
  await application.evaluate(({ dialog }, file) => {
    const original = dialog.showOpenDialog;
    dialog.showOpenDialog = (async () => { dialog.showOpenDialog = original; return { canceled: false, filePaths: [file] }; }) as typeof dialog.showOpenDialog;
  }, folder);
  await page.evaluate(() => window.r89!.scanLibrary());
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search library' }).fill('locked-schematic.pdf');
  await page.getByRole('listitem').filter({ hasText: 'locked-schematic.pdf' }).click();
  // Opening a password-protected document must leave its password form reachable.
  await expect(page.getByLabel('PDF password')).toBeVisible();
  await page.getByLabel('PDF password').fill('wrong-password');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await page.getByLabel('Incorrect password. Try again.').fill('bench-test');
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
  await expect.poll(async () => (await page.evaluate(() => window.r89!.findInSchematics('R89_PASSWORD_TEST'))).length).toBe(1);
});

test('no unhandled renderer errors', () => { expect(errors).toEqual([]); });
