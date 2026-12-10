import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AppState } from '../../src/app/store';
import { simpleSchematic } from './fixtures';

const previous = process.env.R89_PREVIOUS_EXECUTABLE ?? path.resolve('release/0.1.6/win-unpacked/R89 BoardView.exe');
const { version } = JSON.parse(readFileSync(path.resolve('package.json'), 'utf8')) as { version: string };

test('BoardPilot retains a previous release profile, notes and linked schematic', async () => {
  test.skip(!existsSync(previous), 'Requires the previous R89 BoardView executable.');
  const profile = await mkdtemp(path.join(os.tmpdir(), 'boardpilot-upgrade-'));
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => typeof e[1] === 'string')), R89_TEST: '1', R89_DATA_DIR: profile };
  delete env.ELECTRON_RUN_AS_NODE; delete env.R89_LIBRARY;
  const board = path.resolve('fixtures/real/glasgow/glasgow-kicad-boardview.brd');
  const pdf = path.join(profile, 'upgrade-schematic.pdf');
  await writeFile(pdf, simpleSchematic());
  const errors: string[] = [];
  let app: ElectronApplication | undefined, page: Page;
  async function launch(executablePath?: string) {
    app = await electron.launch({ ...(executablePath ? { executablePath, args: [] } : { args: ['.'] }), env });
    page = await app.firstWindow();
    page.on('pageerror', (e) => errors.push(e.message));
    await expect(page.getByTestId('dropzone')).toBeVisible();
  }
  async function pick(files: string[]) {
    await app!.evaluate(({ dialog }, files) => {
      const original = dialog.showOpenDialog;
      dialog.showOpenDialog = (async () => { dialog.showOpenDialog = original; return { canceled: false, filePaths: files }; }) as typeof dialog.showOpenDialog;
    }, files);
    await page.getByRole('button', { name: /Browse files/ }).click();
    await expect(page.getByRole('button', { name: /Notes & measurements/ })).toBeEnabled();
  }
  try {
    await launch(previous);
    expect(await app!.evaluate(({ app }) => app.getName())).toBe('R89 BoardView');
    await pick([board, pdf]);
    await expect(page!.locator('.r89-pdf-status')).toContainText('1 page indexed');
    await page!.getByRole('button', { name: /Notes & measurements/ }).click();
    await page!.getByRole('textbox', { name: 'Repair note', exact: true }).fill('Preserve this repair record through the BoardPilot rename.');
    await page!.getByRole('textbox', { name: 'voltage', exact: true }).fill('3.3');
    await page!.getByRole('button', { name: 'Save record', exact: true }).click();
    await expect(page!.getByRole('dialog')).toContainText('Saved locally');
    await page!.evaluate(() => {
      const prefs = JSON.parse(localStorage.getItem('boardloupe.prefs.v1')!);
      localStorage.setItem('boardloupe.prefs.v1', JSON.stringify({ ...prefs, otherSide: 'show', colorByNet: true }));
    });
    await app!.close(); app = undefined;

    await launch(process.env.R89_EXECUTABLE);
    expect(await app!.evaluate(({ app }) => ({ name: app.getName(), version: app.getVersion(), profile: app.getPath('userData') }))).toEqual({ name: 'BoardPilot', version, profile });
    await expect(page!).toHaveTitle('BoardPilot');
    await expect(page!.getByRole('heading', { name: 'BoardPilot', exact: true })).toBeVisible();
    const prefs = await page!.evaluate(() => (window as unknown as { boardloupe: { store: { get(): AppState } } }).boardloupe.store.get().prefs);
    expect(prefs).toMatchObject({ otherSide: 'show', colorByNet: true });
    const recent = await page!.evaluate(() => window.r89!.recent());
    expect(recent[0].path).toBe(board);
    await page!.screenshot({ path: test.info().outputPath('boardpilot-welcome.png'), animations: 'disabled' });
    await pick([board]);
    await expect(page!.getByTestId('schematic-panel')).toHaveCount(0);
    await page!.getByRole('button', { name: /Notes & measurements/ }).click();
    await expect(page!.getByRole('dialog')).toContainText('Preserve this repair record through the BoardPilot rename.');
    await expect(page!.getByRole('dialog')).toContainText('Voltage: 3.3 V');
    await page!.keyboard.press('Escape');
    await page!.getByRole('button', { name: 'Board + schematic', exact: true }).click();
    await expect(page!.locator('.r89-pdf-status')).toContainText('1 page indexed');
    await page!.getByRole('button', { name: 'Report (A4 PDF)', exact: true }).click();
    const preview = page!.getByTestId('report-preview');
    await expect.poll(() => preview.getAttribute('srcdoc')).toContain('Generated with BoardPilot ' + version);
    const html = await preview.getAttribute('srcdoc');
    expect(html).toContain('R89 Repairs');
    expect(html).not.toContain('R89 BoardView');
    await expect(page!.frameLocator('[data-testid="report-preview"]').locator('.brand svg')).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await app?.close(); }
});
