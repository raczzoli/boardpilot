import { test, expect, _electron as electron, type Page } from '@playwright/test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { desktopPage, simpleSchematic as schematic } from './fixtures';

const boardText = `(kicad_pcb (version 20221018) (generator pcbnew)
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal)) (net 1 "GND") (net 2 "SIGNAL")
  (footprint "BGA64" (layer "F.Cu") (at 0 0) (fp_text reference "U1" (at 3.5 3.5) (layer "F.SilkS"))
    ${Array.from({ length: 64 }, (_, i) => `(pad "${i + 1}" smd circle (at ${i % 8} ${Math.floor(i / 8)}) (size 0.4 0.4) (layers "F.Cu") (net ${i % 3 ? '2 "SIGNAL"' : '1 "GND"'}))`).join('\n')})
  (footprint "RotatedQuad" (layer "F.Cu") (at 20 20) (fp_text reference "R45" (at 0 0) (layer "F.SilkS"))
    (pad "1" smd rect (at 0 0 45) (size 2 2) (layers "F.Cu") (net 2 "SIGNAL")))
  (via (at 100 100) (size 0.5) (drill 0.2) (layers "F.Cu" "B.Cu") (net 1))
  (via (at 110 100) (size 0.5) (drill 0.2) (layers "F.Cu" "B.Cu") (net 2))
  (via (at 120 100) (size 0.5) (drill 0.2) (layers "F.Cu" "B.Cu") (net 1)))`;

async function drop(page: Page, files: { name: string; text: string }[]) {
  const data = await page.evaluateHandle((files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(new File([f.text], f.name)); return dt; }, files);
  await page.locator('body').dispatchEvent('drop', { dataTransfer: data });
  await data.dispose();
}
async function clickWorld(page: Page, x: number, y: number) {
  await expect.poll(() => page.evaluate(() => Math.abs(window.boardloupe.viewer.view.width - document.querySelector('[data-testid="board-canvas"]')!.getBoundingClientRect().width))).toBeLessThan(0.1);
  const point = await page.evaluate(([x, y]) => { const v = window.boardloupe.viewer; v.setView({ cx: x, cy: y, scale: 30 }); return window.boardloupe.toScreen(x, y); }, [x, y]);
  await page.getByTestId('board-canvas').click({ position: { x: point[0], y: point[1] } });
}
async function padColors(page: Page) {
  return page.evaluate(() => {
    const v = window.boardloupe.viewer; v.renderNow();
    const r = v.renderer! as unknown as { colors: { pin: Uint8Array; pinEmph: Uint8Array }; gl: WebGL2RenderingContext; pads: { colorBuf: WebGLBuffer; emphBuf: WebGLBuffer } };
    if (r.colors) return { pin: [...r.colors.pin], emph: [...r.colors.pinEmph] };
    const gl = r.gl, previous = gl.getParameter(gl.ARRAY_BUFFER_BINDING), color = new Uint8Array(v.model!.pins.count * 4), emph = new Uint8Array(v.model!.pins.count);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.pads.colorBuf); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, color);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.pads.emphBuf); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, emph);
    gl.bindBuffer(gl.ARRAY_BUFFER, previous);
    return { pin: [...color], emph: [...emph] };
  });
}
async function guideCount(page: Page) {
  return page.evaluate(() => { const r = window.boardloupe.viewer.renderer! as unknown as { rats: Float64Array | { count: number } | null }; return r.rats instanceof Float64Array ? r.rats.length / 4 : r.rats?.count ?? 0; });
}
for (const fallback of [false, true]) test(`component selection, ground and via detail (${fallback ? 'Canvas2D' : 'WebGL2'})`, async () => {
  const data = await mkdtemp(path.join(os.tmpdir(), 'r89-display-'));
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => typeof e[1] === 'string')), R89_TEST: '1', R89_DATA_DIR: data };
  delete env.ELECTRON_RUN_AS_NODE; delete env.R89_LIBRARY;
  const launch = () => electron.launch({ ...(process.env.R89_EXECUTABLE ? { executablePath: process.env.R89_EXECUTABLE, args: [] } : { args: ['.'] }), env });
  let app = await launch();
  try {
    let page = await desktopPage(app);
    await expect(page.getByTestId('dropzone')).toContainText('boardview or PDF');
    await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
    await page.evaluate((fallback) => localStorage.setItem('boardloupe.prefs.v1', JSON.stringify({ forceCanvas2d: fallback })), fallback);
    await app.close(); app = await launch(); page = await desktopPage(app);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
    await expect(page.getByTestId('dropzone')).toBeVisible();
    await drop(page, [{ name: 'display.kicad_pcb', text: boardText }]);
    await expect(page.getByTestId('inspector')).toBeVisible();
    await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.boardloupe.viewer.renderer?.kind)).toBe(fallback ? 'canvas2d' : 'webgl2');
    const plain = await padColors(page);
    await clickWorld(page, 3.5, -3.5);
    await expect.poll(() => page.evaluate(() => window.boardloupe.viewer.highlight.part)).toBe(0);
    expect(await padColors(page)).toEqual(plain);
    const image = await page.evaluate(() => window.boardloupe.viewer.captureImage({ minDpr: 1 })?.url);
    if (image) await writeFile(test.info().outputPath('selected-bga.png'), Buffer.from(image.split(',')[1], 'base64'));
    const corner = await page.evaluate(() => {
      const m = window.boardloupe.viewer.model!, pin = m.parts.pinStart[m.parts.name.indexOf('R45')];
      const angle = m.pins.rot[pin] * Math.PI / 180;
      return { pin, x: m.pins.x[pin] + 0.9 * (Math.cos(angle) - Math.sin(angle)), y: m.pins.y[pin] + 0.9 * (Math.sin(angle) + Math.cos(angle)) };
    });
    await clickWorld(page, corner.x, corner.y);
    await expect.poll(() => page.evaluate(() => window.boardloupe.viewer.highlight.pin)).toBe(corner.pin);
    await clickWorld(page, 0.82, 0); // Left edge of BGA pin 2.
    await expect.poll(() => page.evaluate(() => window.boardloupe.viewer.highlight.pin)).toBe(1);
    await clickWorld(page, 0.18, 0); // Right edge of adjacent GND pad.
    await expect.poll(() => page.evaluate(() => window.boardloupe.viewer.highlight.pin)).toBe(0);
    expect(await guideCount(page)).toBe(0);
    const ground = await padColors(page);
    expect(ground.pin.slice(12, 15)).toEqual([66, 214, 255]);
    expect(ground.emph.filter(Boolean)).toHaveLength(1);
    await clickWorld(page, 100, -100); // GND via
    await expect.poll(() => page.evaluate(() => window.boardloupe.viewer.highlight.via)).toBe(0);
    expect(await guideCount(page)).toBe(0);
    await page.keyboard.press('Escape');
    const detail = await page.evaluate(() => {
      const v = window.boardloupe.viewer, saved = { ...v.opts };
      v.setOptions({ showPins: false, showBodies: false, showOutline: false, showTraces: false, showVias: true });
      const r = v.renderer! as unknown as { canvas: HTMLCanvasElement; gl?: WebGL2RenderingContext; ctx?: CanvasRenderingContext2D };
      const sample = (diameterPx: number, centerX = 100) => {
        v.setView({ cx: centerX, cy: -100, scale: diameterPx / 0.5 }); v.renderNow();
        const n = Math.ceil(16 * r.canvas.width / v.view.width), x = Math.floor((r.canvas.width - n) / 2), y = Math.floor((r.canvas.height - n) / 2);
        const pixels = r.ctx ? r.ctx.getImageData(x, y, n, n).data : new Uint8Array(n * n * 4);
        if (r.gl) r.gl.readPixels(x, y, n, n, r.gl.RGBA, r.gl.UNSIGNED_BYTE, pixels);
        let ink = 0;
        for (let i = 0; i < pixels.length; i += 4) ink += Math.max(0, pixels[i] - v.palette.bg[0], pixels[i + 1] - v.palette.bg[1], pixels[i + 2] - v.palette.bg[2]);
        return { ink, pick: v.pickAt(v.view.width / 2, v.view.height / 2) };
      };
      const far = sample(1), middle = sample(4), near = sample(10);
      v.setHighlight({ ...v.highlight, via: 0, nets: [v.model!.vias.net[0]] });
      const selected = sample(1);
      const hiddenGround = sample(1, 120);
      v.setHighlight({ part: -1, pin: -1, nets: [], parts: [], isolate: false, hideUnselectedNets: false }); v.setOptions(saved);
      return { far, middle, near, selected, hiddenGround };
    });
    expect(detail.far.ink).toBe(0); expect(detail.far.pick).toBeNull();
    expect(detail.middle.ink).toBeGreaterThan(0); expect(detail.near.ink).toBeGreaterThan(detail.middle.ink);
    expect(detail.near.pick).toEqual({ kind: 'via', index: 0 });
    expect(detail.selected.ink).toBeGreaterThan(0); expect(detail.selected.pick).toEqual({ kind: 'via', index: 0 });
    expect(detail.hiddenGround).toEqual({ ink: 0, pick: null });
    if (!fallback) {
      await drop(page, [{ name: 'display.pdf', text: schematic() }]);
      await expect(page.getByTestId('schematic-panel')).toBeVisible();
      await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
      await page.getByRole('button', { name: 'Unlink PDF', exact: true }).click();
      await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
      const pdfPath = path.join(data, 'display.pdf'); await writeFile(pdfPath, schematic());
      await app.evaluate(({ dialog }, file) => { const original = dialog.showOpenDialog; dialog.showOpenDialog = (async () => { dialog.showOpenDialog = original; return { canceled: false, filePaths: [file] }; }) as typeof dialog.showOpenDialog; }, pdfPath);
      await page.getByRole('button', { name: 'Link PDF', exact: true }).click();
      await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
      await app.close(); app = await launch(); page = await desktopPage(app);
      await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
      await expect(page.getByTestId('dropzone')).toBeVisible();
      await drop(page, [{ name: 'display.kicad_pcb', text: boardText }]);
      await expect(page.getByRole('button', { name: 'Notes & measurements', exact: true })).toBeEnabled();
      await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
      await page.getByRole('button', { name: 'Board + schematic', exact: true }).click();
      await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
      // Replacing a board closes its schematic; simultaneous drops reopen it.
      await drop(page, [{ name: 'display.kicad_pcb', text: boardText }]);
      await expect(page.getByTestId('schematic-panel')).toHaveCount(0);
      await drop(page, [{ name: 'display.kicad_pcb', text: boardText }, { name: 'display.pdf', text: schematic() }]);
      await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
      // The reverse order works too: opening the first board keeps an explicitly opened PDF.
      await app.close(); app = await launch(); page = await desktopPage(app);
      await expect(page.getByTestId('dropzone')).toBeVisible();
      await drop(page, [{ name: 'display.pdf', text: schematic() }]);
      await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
      await drop(page, [{ name: 'display.kicad_pcb', text: boardText }]);
      await expect(page.getByTestId('inspector')).toBeVisible();
      await expect(page.locator('.r89-pdf-status')).toContainText('1 page indexed');
    }
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
