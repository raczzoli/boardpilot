import { test, expect, _electron as electron, type Page } from '@playwright/test';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Viewer } from '../../src/app/viewer';

declare global { interface Window { boardloupe: { viewer: Viewer; toScreen(x: number, y: number): [number, number] } } }

async function clickConnectedPoint(page: Page, kind: 'pin' | 'via', index?: number) {
  // Opening the inspector resizes the canvas; wait for its ResizeObserver.
  await expect.poll(() => page.evaluate(() => Math.abs(window.boardloupe.viewer.view.width - document.querySelector('[data-testid="board-canvas"]')!.getBoundingClientRect().width))).toBeLessThan(0.1);
  const point = await page.evaluate(({ kind, index }) => {
    const viewer = window.boardloupe.viewer, m = viewer.model!;
    let chosen = index ?? -1;
    const points = kind === 'pin' ? m.pins : m.vias;
    if (chosen < 0) for (let i = 0; i < points.count; i++) {
      const net = points.net[i];
      if (net >= 0 && m.nets.flags[net] === 0 && m.nets.pinStart[net + 1] - m.nets.pinStart[net] >= 3 && (kind === 'via' || m.pins.side[i] & 1)) { chosen = i; break; }
    }
    if (chosen < 0) throw new Error('No connected point in the real fixture');
    const x = points.x[chosen], y = points.y[chosen];
    if (kind === 'pin') viewer.setOptions({ side: m.pins.side[chosen] === 2 ? 2 : 1 });
    let clickX = x, clickY = y, scale = 24;
    if (kind === 'pin') {
      let hw = viewer.scene!.pinHW[chosen], hh = viewer.scene!.pinHH[chosen];
      if (m.pins.shape[chosen] < 2) hw = hh = Math.min(hw, hh);
      const dx = hw >= hh ? 0.8 * hw : 0, dy = hw >= hh ? 0 : 0.8 * hh;
      const angle = m.pins.rot[chosen] * Math.PI / 180;
      clickX += dx * Math.cos(angle) - dy * Math.sin(angle);
      clickY += dx * Math.sin(angle) + dy * Math.cos(angle);
      scale = 50 / Math.max(hw, hh);
    }
    // Click visible copper forty CSS pixels from a pin's centre. The old
    // centre-only target would select its component instead of its net.
    viewer.setView({ cx: x, cy: y, scale });
    return { index: chosen, net: points.net[chosen], position: window.boardloupe.toScreen(clickX, clickY) };
  }, { kind, index });
  await page.getByTestId('board-canvas').click({ position: { x: point.position[0], y: point.position[1] } });
  await expect.poll(() => page.evaluate((kind) => kind === 'pin' ? window.boardloupe.viewer.highlight.pin : window.boardloupe.viewer.highlight.via, kind)).toBe(point.index);
  return point;
}

async function drawnConnections(page: Page) {
  return page.evaluate(() => {
    const viewer = window.boardloupe.viewer, m = viewer.model!;
    viewer.renderNow();
    // Read the uploaded geometry: verifies that the real click reaches the renderer.
    const renderer = viewer.renderer! as unknown as {
      kind: string; gl: WebGL2RenderingContext;
      rats: null | Float64Array | { count: number; bufs: WebGLBuffer[]; colorBuf: WebGLBuffer };
    };
    let segs: number[] = [], alpha: number | null = null, width: number | null = null, dash: number | null = null;
    if (renderer.rats instanceof Float64Array) segs = [...renderer.rats];
    else if (renderer.rats) {
      const gl = renderer.gl, batch = renderer.rats, previous = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      const positions = new Float32Array(batch.count * 4), colors = new Uint8Array(4), widths = new Float32Array(1);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.bufs[0]); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, positions);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.colorBuf); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, colors);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.bufs[1]); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, widths);
      gl.bindBuffer(gl.ARRAY_BUFFER, previous);
      segs = [...positions].map((v, i) => v + (i % 2 ? viewer.scene!.originY : viewer.scene!.originX));
      alpha = colors[3]; width = -widths[0];
      const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram;
      const location = gl.getUniformLocation(program, 'u_dash');
      dash = location ? gl.getUniform(program, location) as number : null;
    }
    const pin = viewer.highlight.pin, via = viewer.highlight.via ?? -1;
    const table = pin >= 0 ? m.pins : m.vias, index = pin >= 0 ? pin : via;
    if (index < 0) return { count: segs.length / 4, valid: !segs.length, alpha, width };
    const x = table.x[index], y = table.y[index], net = table.net[index];
    const expected: [number, number][] = [];
    for (const t of [m.pins, m.vias]) for (let i = 0; i < t.count; i++) if (t.net[i] === net && (t.x[i] !== x || t.y[i] !== y)) expected.push([t.x[i], t.y[i]]);
    const expectedCount = expected.length;
    let anchored = true;
    for (let i = 0; i < segs.length; i += 4) {
      if (Math.abs(segs[i] - x) > 0.001 || Math.abs(segs[i + 1] - y) > 0.001) anchored = false;
      // GPU coordinates use Float32, so compare with a sub-pad tolerance.
      const target = expected.findIndex(([tx, ty]) => Math.abs(tx - segs[i + 2]) < 0.001 && Math.abs(ty - segs[i + 3]) < 0.001);
      if (target >= 0) expected.splice(target, 1);
    }
    return { count: segs.length / 4, valid: anchored && expectedCount === segs.length / 4 && expected.length === 0, expectedCount, unmatched: expected.slice(0, 3), anchored, alpha, width, dash };
  });
}

for (const fallback of [false, true]) test(`pad clicks show subtle connections and follow selection (${fallback ? 'Canvas2D' : 'WebGL2'})`, async () => {
  const data = await mkdtemp(path.join(os.tmpdir(), 'r89-connections-'));
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => typeof e[1] === 'string')), R89_TEST: '1', R89_DATA_DIR: data };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.R89_LIBRARY;
  const executablePath = process.env.R89_EXECUTABLE;
  const launch = () => electron.launch({ ...(executablePath ? { executablePath, args: [] } : { args: ['.'] }), env });
  let app = await launch();
  try {
    let page = await app.firstWindow();
    const errors: string[] = [];
    await expect(page.getByRole('toolbar', { name: 'Main toolbar' })).toBeVisible();
    // Simulate an existing profile: the old manual air-wire option was disabled.
    await page.evaluate((fallback) => localStorage.setItem('boardloupe.prefs.v1', JSON.stringify({ showRatsnest: false, forceCanvas2d: fallback })), fallback);
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    page.on('pageerror', (e) => errors.push(e.message));
    await expect(page.getByRole('toolbar', { name: 'Main toolbar' })).toBeVisible();
    await page.locator('#bs-file-input').setInputFiles('fixtures/real/glasgow/glasgow.kicad_pcb');
    await expect(page.getByTestId('inspector')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.boardloupe.viewer.renderer?.kind)).toBe(fallback ? 'canvas2d' : 'webgl2');
    expect(await page.evaluate(() => window.boardloupe.viewer.opts.showRatsnest)).toBe(false);
    const first = await clickConnectedPoint(page, 'pin');
    let drawn = await drawnConnections(page);
    expect(drawn).toMatchObject({ valid: true }); expect(drawn.count).toBeGreaterThan(1);
    if (!fallback) { expect(drawn.width).toBeCloseTo(0.8); expect(drawn.alpha).toBeLessThan(150); expect(drawn.alpha).toBeGreaterThan(50); expect(drawn.dash).toBe(0); }
    if (!fallback) {
      const png = await page.evaluate(() => { const viewer = window.boardloupe.viewer; viewer.fit(); return viewer.captureImage({ minDpr: 1 })?.url; });
      if (png) {
        const screenshot = test.info().outputPath('connection-guides.png');
        await writeFile(screenshot, Buffer.from(png.split(',')[1], 'base64'));
        await test.info().attach('connection-guides', { path: screenshot, contentType: 'image/png' });
      }
    }
    const second = await page.evaluate(({ net, index }) => {
      const m = window.boardloupe.viewer.model!;
      return [...m.nets.pinIndex.slice(m.nets.pinStart[net], m.nets.pinStart[net + 1])].find((p) => p !== index && (m.pins.x[p] !== m.pins.x[index] || m.pins.y[p] !== m.pins.y[index]))!;
    }, first);
    await clickConnectedPoint(page, 'pin', second);
    drawn = await drawnConnections(page); expect(drawn.valid).toBe(true);
    if (!fallback) expect(drawn.alpha).toBeLessThan(150);
    await page.getByRole('button', { name: 'Layers & display', exact: true }).click();
    await page.getByText('Connections on pad click', { exact: true }).click();
    await expect(page.getByRole('checkbox', { name: /^Connections on pad click/ })).not.toBeChecked();
    await expect.poll(async () => (await drawnConnections(page)).count).toBe(0);
    await page.getByText('Connections on pad click', { exact: true }).click();
    await expect(page.getByRole('checkbox', { name: /^Connections on pad click/ })).toBeChecked();
    await page.getByRole('button', { name: 'Layers & display', exact: true }).click();
    await clickConnectedPoint(page, 'via');
    expect((await drawnConnections(page)).valid).toBe(true);
    await page.keyboard.press('Escape');
    expect((await drawnConnections(page)).count).toBe(0);
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
