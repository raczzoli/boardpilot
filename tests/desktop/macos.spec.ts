import { test, expect } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { desktopPage, launchDesktop } from './fixtures';

test.skip(process.platform !== 'darwin', 'Requires macOS.');

async function launchMac() {
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')), R89_TEST: '1', R89_DATA_DIR: await mkdtemp(path.join(os.tmpdir(), 'boardpilot-mac-')) };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.R89_LIBRARY;
  return launchDesktop(env);
}

test('macOS quits cleanly from the start screen', async () => {
  test.setTimeout(30000);
  const app = await launchMac();
  const child = app.process();
  try {
    const page = await desktopPage(app);
    await expect(page.getByTestId('dropzone')).toBeVisible();
  } finally {
    await app.close();
  }
  expect(child.exitCode).toBe(0);
});

test('macOS supports native copy, paste, and undo in text fields', async () => {
  const app = await launchMac();
  try {
    const page = await desktopPage(app);
    await page.locator('#bs-file-input').setInputFiles('fixtures/real/glasgow/glasgow-kicad-boardview.brd');
    const search = page.locator('#bs-search');
    await search.fill('U1');
    await search.press('Meta+a');
    await search.press('Meta+c');
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('U1');
    await search.fill('');
    await search.press('Meta+v');
    await expect(search).toHaveValue('U1');
    await search.press('Meta+z');
    await expect(search).toHaveValue('');
  } finally {
    await app.close();
  }
});
