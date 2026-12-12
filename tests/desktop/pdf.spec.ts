import { test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { desktopPage, launchDesktop } from './fixtures';

/** Original fixture: upright text/corner colours with mixed native /Rotate values. */
function schematic(count = 24) {
  const rotations = [90, 0, 180, 270];
  const objects = ['', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids: number[] = [];
  for (let i = 0; i < count; i++) {
    const rotation = rotations[i % 4], w = i === 2 ? 360 : 600, h = i === 2 ? 600 : 360;
    const matrix = rotation === 90 ? `0 1 -1 0 ${h} 0` : rotation === 180 ? `-1 0 0 -1 ${w} ${h}` : rotation === 270 ? `0 -1 1 0 0 ${w}` : '1 0 0 1 0 0';
    const content = `q ${matrix} cm 1 0 0 rg 10 ${h - 30} 20 20 re f 0 0 1 rg ${w - 30} 10 20 20 re f 0 0 0 rg /Span << /MCID 0 >> BDC BT /F1 20 Tf 40 ${h - 65} Td (PAGE ${i + 1}) Tj 0 -35 Td () Tj 0 -35 Td (${i === 18 || i === 23 ? 'U1' : 'COMPONENT_' + (i + 1)}) Tj ET EMC Q`;
    const page = objects.length + 1;
    kids.push(page);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${rotation % 180 ? h : w} ${rotation % 180 ? w : h}] ${rotation === 90 ? '' : `/Rotate ${rotation}`} /Resources << /Font << /F1 3 0 R >> >> /Contents ${page + 1} 0 R ${i === 0 ? `/Annots [${page + 2} 0 R]` : ''} >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    if (i === 0) {
      const stamp = '0 1 0 rg 0 0 30 30 re f';
      objects.push(`<< /Type /Annot /Subtype /Stamp /Rect [80 240 110 270] /F 4 /AP << /N ${page + 3} 0 R >> >>`);
      objects.push(`<< /Type /XObject /Subtype /Form /BBox [0 0 30 30] /Resources << >> /Length ${stamp.length} >>\nstream\n${stamp}\nendstream`);
    }
  }
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Rotate 90 /Kids [${kids.map((n) => `${n} 0 R`).join(' ')}] /Count ${count} >>`;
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
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')), R89_TEST: '1', R89_DATA_DIR: await mkdtemp(path.join(os.tmpdir(), 'r89-pdf-')) };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await launchDesktop(env);
  page = await desktopPage(app);
  page.on('pageerror', (e) => errors.push(e.message));
  await expect(page.getByTestId('dropzone')).toBeVisible();
});
test.afterEach(async () => {
  if (test.info().status !== test.info().expectedStatus && page && !page.isClosed()) {
    console.log('PDF state at failure:', await page.evaluate(() => {
      const state = (window as unknown as { boardloupe: { workbench: { get(): { page: number; pdfNavigation: unknown; query: string } } } }).boardloupe.workbench.get();
      const container = document.querySelector('.r89-pdf-scroll')!;
      const c = container?.getBoundingClientRect();
      return { page: state.page, navigation: state.pdfNavigation, query: state.query, top: container?.scrollTop,
        pages: [...document.querySelectorAll<HTMLElement>('.pdfViewer .page')].map((el) => ({ page: el.dataset.pageNumber, top: el.getBoundingClientRect().top - c.top, height: el.clientHeight, canvas: !!el.querySelector('canvas'), text: !!el.querySelector('.textLayer:not([hidden])') })).filter((el) => el.canvas || el.top > -el.height && el.top < c.height) };
    }));
  }
  await app?.close(); expect(errors).toEqual([]);
});

async function openFixture(count = 24) {
  await page.locator('#r89-pdf-input').setInputFiles({ name: 'rotations.pdf', mimeType: 'application/pdf', buffer: schematic(count) });
  await expect(page.locator('.r89-pdf-status')).toContainText(`${count} ${count === 1 ? 'page' : 'pages'} indexed`);
  await expect(page.locator('.pdfViewer .page')).toHaveCount(count);
}
async function go(number: number) {
  await page.getByRole('spinbutton', { name: 'PDF page', exact: true }).fill(String(number));
  await page.getByRole('spinbutton', { name: 'PDF page', exact: true }).press('Enter');
  await expect(page.locator(`.page[data-page-number="${number}"] .textLayer:not([hidden])`)).toBeVisible();
  await expect(page.locator(`.page[data-page-number="${number}"] canvas`).first()).toBeVisible();
  await expect(page.locator(`.page[data-page-number="${number}"]`)).toBeInViewport();
}
async function scrollTo(number: number) {
  await page.locator(`.page[data-page-number="${number}"]`).evaluate((el) => {
    const container = el.closest('.r89-pdf-scroll')!;
    container.scrollTop += el.getBoundingClientRect().top - container.getBoundingClientRect().top;
  });
  await expect(page.locator(`.page[data-page-number="${number}"]`)).toBeInViewport();
  await expect.poll(async () => {
    const current = await page.getByRole('spinbutton', { name: 'PDF page', exact: true }).inputValue();
    return page.locator(`.page[data-page-number="${current}"]`).evaluate((el) => {
      const r = el.getBoundingClientRect(), c = el.closest('.r89-pdf-scroll')!.getBoundingClientRect();
      return r.bottom > c.top && r.top < c.bottom;
    });
  }).toBe(true);
}

test('native rotation, portrait/landscape, text alignment and manual rotation reset', async () => {
  await openFixture();
  for (const n of [1, 2, 3, 4]) {
    await go(n);
    await expect(async () => {
      const sample = await page.locator(`.page[data-page-number="${n}"]`).evaluate((el) => {
        const canvas = el.querySelector('canvas')!, r = canvas.getBoundingClientRect();
        const text = [...el.querySelectorAll<HTMLElement>('.textLayer span[dir]')].find((s) => s.textContent?.startsWith('PAGE'))!.getBoundingClientRect();
        const ctx = canvas.getContext('2d')!;
        const pixel = (x: number, y: number) => [...ctx.getImageData(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1).data].slice(0, 3);
        const w = r.width > r.height ? 600 : 360, h = r.width > r.height ? 360 : 600;
        const x = Math.max(0, Math.floor((text.x - r.x) * canvas.width / r.width));
        const y = Math.max(0, Math.floor((text.y - r.y) * canvas.height / r.height));
        const pixels = ctx.getImageData(x, y, Math.ceil(text.width * canvas.width / r.width), Math.ceil(text.height * canvas.height / r.height)).data;
        let ink = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 100 && pixels[i + 1] < 100 && pixels[i + 2] < 100) ink++;
        return { width: r.width, height: r.height, textRatio: text.width / text.height, red: pixel(20 / w, 20 / h), blue: pixel(1 - 20 / w, 1 - 20 / h), stamp: pixel(255 / w, 95 / h), ink };
      });
      const ratio = n === 3 ? 360 / 600 : 600 / 360;
      // Each rendered dimension may round by one CSS pixel at fit-to-width scale.
      expect(Math.abs(sample.width - sample.height * ratio)).toBeLessThanOrEqual(1 + ratio);
      expect(sample.textRatio).toBeGreaterThan(2);
      expect(sample.red).toEqual([255, 0, 0]); expect(sample.blue).toEqual([0, 0, 255]);
      if (n === 1) expect(sample.stamp).toEqual([0, 255, 0]);
      expect(sample.ink).toBeGreaterThan(20);
    }).toPass({ timeout: 15000 });
  }
  await go(1);
  await page.getByRole('button', { name: 'Rotate schematic', exact: true }).click();
  await expect.poll(() => page.locator('.page[data-page-number="1"] canvas').first().evaluate((c) => c.clientWidth / c.clientHeight)).toBeLessThan(1);
  await openFixture(1);
  await expect.poll(() => page.locator('.page canvas').first().evaluate((c) => c.clientWidth / c.clientHeight)).toBeGreaterThan(1.5);
  await page.getByRole('button', { name: 'PDF options', exact: true }).click();
  await page.getByRole('button', { name: 'Unlink PDF', exact: true }).click();
  await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
});

test('continuous scrolling, bounded canvases, distant search and linked references', async () => {
  await page.locator('#bs-file-input').setInputFiles('fixtures/real/glasgow/glasgow-kicad-boardview.brd');
  await expect(page.getByTestId('inspector')).toBeVisible();
  await openFixture();
  await go(1);
  const scroll = page.locator('.r89-pdf-scroll');
  await scroll.hover();
  const before = await scroll.evaluate((el) => el.scrollTop);
  await page.mouse.wheel(0, 440);
  // Wheel input is delivered by the compositor after mouse.wheel resolves.
  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(before + 439);
  await expect.poll(() => page.getByRole('spinbutton', { name: 'PDF page', exact: true }).inputValue()).not.toBe('1');
  for (const n of [5, 9, 13, 17, 21, 24]) {
    await scrollTo(n);
    await expect(page.locator(`.page[data-page-number="${n}"] canvas`).first()).toBeVisible();
  }
  expect(await page.locator('.page canvas').count()).toBeLessThan(18);
  await go(23);
  await page.keyboard.press('ControlOrMeta+f');
  await page.getByRole('textbox', { name: 'Search schematic' }).fill('U1');
  await expect(page.getByTestId('pdf-result-count')).toHaveText('1 / 2');
  await page.getByRole('button', { name: 'Previous schematic match', exact: true }).click();
  await expect(page.locator('.page[data-page-number="24"] .r89-active-match')).toBeInViewport();
  await page.getByRole('button', { name: 'Next schematic match', exact: true }).click();
  await expect(page.getByRole('spinbutton', { name: 'PDF page', exact: true })).toHaveValue('19');
  const hit = page.locator('.page[data-page-number="19"] .r89-active-match');
  await expect(hit).toHaveText('U1');
  await expect(hit).toBeInViewport();
  await hit.click();
  await expect(page.getByTestId('inspector')).toContainText('U1');
  await scrollTo(22);
  await page.getByRole('button', { name: 'Zoom PDF in', exact: true }).click();
  await expect(page.locator('.page[data-page-number="22"]')).toBeInViewport();
  await expect(hit).not.toBeInViewport();
  const remembered = await page.getByRole('spinbutton', { name: 'PDF page', exact: true }).inputValue();
  await page.getByRole('button', { name: 'Board only', exact: true }).click();
  await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
  await page.getByRole('button', { name: 'Board + schematic', exact: true }).click();
  await expect(page.locator(`.page[data-page-number="${remembered}"]`)).toBeInViewport();
  await expect(hit).not.toBeInViewport();
  await page.getByRole('button', { name: 'Search schematic', exact: true }).click();
  await page.getByRole('button', { name: 'Next schematic match', exact: true }).click();
  await expect(page.locator('.page[data-page-number="24"] .r89-active-match')).toBeInViewport();
  await page.getByRole('combobox', { name: 'Schematic occurrences', exact: true }).selectOption('0');
  await expect(hit).toBeInViewport();
  await page.getByRole('button', { name: 'Fit schematic width', exact: true }).click();
  await go(2);
  await page.getByRole('button', { name: 'Next PDF page', exact: true }).click();
  await expect(page.getByRole('spinbutton', { name: 'PDF page', exact: true })).toHaveValue('3');
  const historyLength = await page.evaluate(() => (window as unknown as { boardloupe: { store: { get(): { history: unknown[] } } } }).boardloupe.store.get().history.length);
  await page.locator('#bs-search').fill('U1');
  await page.getByRole('listbox', { name: 'Search results' }).getByRole('option').first().click();
  await expect(hit).toBeInViewport();
  expect(await page.evaluate(() => (window as unknown as { boardloupe: { store: { get(): { history: unknown[] } } } }).boardloupe.store.get().history.length)).toBe(historyLength);
});

test('local Dell schematics preserve page metadata and scroll to the final page', async () => {
  test.skip(!process.env.R89_CORPUS, 'Private corpus is opt-in.');
  const directory = path.join(process.env.R89_CORPUS!, 'dell');
  const files = (await readdir(directory, { recursive: true })).filter((f) => f.toLowerCase().endsWith('.pdf'));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    await page.locator('#r89-pdf-input').setInputFiles(path.join(directory, file));
    await expect(page.getByRole('toolbar', { name: 'PDF controls', exact: true })).toHaveAttribute('title', path.basename(file));
    await expect(page.locator('.r89-pdf-status')).toContainText('pages indexed', { timeout: 60000 });
    const metadata = await page.evaluate(async () => {
      const api = (window as unknown as { boardloupe: { workbench: { get(): { pdf: { document: import('pdfjs-dist').PDFDocumentProxy } } } } }).boardloupe;
      const pdf = api.workbench.get().pdf.document;
      const result = [];
      for (const n of [1, Math.min(2, pdf.numPages), pdf.numPages]) {
        const page = await pdf.getPage(n), v = page.getViewport({ scale: 1 });
        result.push({ page: n, rotation: page.rotate, ratio: v.width / v.height });
      }
      return result;
    });
    for (const item of metadata) {
      await go(item.page);
      const ratio = await page.locator(`.page[data-page-number="${item.page}"] canvas`).first().evaluate((c) => c.clientWidth / c.clientHeight);
      expect(ratio).toBeCloseTo(item.ratio, 2);
    }
    await go(2);
    const canvas = await page.locator('.page[data-page-number="2"] canvas').first().evaluate((c) => (c as HTMLCanvasElement).toDataURL());
    await writeFile(test.info().outputPath(path.basename(file) + '.png'), Buffer.from(canvas.split(',')[1], 'base64'));
    await scrollTo(metadata.at(-1)!.page);
    console.log(path.basename(file), JSON.stringify(metadata));
  }
});
