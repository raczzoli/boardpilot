/** Render the vector app mark at native Windows icon sizes, without extra dependencies. */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: executable } = await import('electron');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(executable, [fileURLToPath(import.meta.url)], { cwd: root, env, stdio: 'inherit', windowsHide: true });
  child.on('error', (error) => { console.error(error); process.exitCode = 1; });
  child.on('exit', (code) => { process.exitCode = code ?? 1; });
} else {
  const { app, BrowserWindow } = await import('electron');
  app.setPath('userData', mkdtempSync(path.join(os.tmpdir(), 'boardpilot-icons-')));
  app.whenReady().then(async () => {
    const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256, 512];
    const svg = await readFile(path.join(root, 'src/app/brand-mark.svg'), 'utf8');
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, offscreen: true } });
    await window.loadURL('data:text/html,<html><body></body></html>');
    const pngs = await window.webContents.executeJavaScript(`(async () => {
      const source = new Image();
      source.src = ${JSON.stringify('data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'))};
      await source.decode();
      return ${JSON.stringify(sizes)}.map(size => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.getContext('2d').drawImage(source, 0, 0, size, size);
        return canvas.toDataURL('image/png').split(',')[1];
      });
    })()`);
    const frames = pngs.map((png) => Buffer.from(png, 'base64'));
    const count = sizes.length - 1;
    const directory = Buffer.alloc(6 + count * 16);
    directory.writeUInt16LE(1, 2);
    directory.writeUInt16LE(count, 4);
    let offset = directory.length;
    for (let i = 0; i < count; i++) {
      const entry = 6 + i * 16;
      directory[entry] = directory[entry + 1] = sizes[i] === 256 ? 0 : sizes[i];
      directory.writeUInt16LE(1, entry + 4);
      directory.writeUInt16LE(32, entry + 6);
      directory.writeUInt32LE(frames[i].length, entry + 8);
      directory.writeUInt32LE(offset, entry + 12);
      offset += frames[i].length;
    }
    await mkdir(path.join(root, 'assets'), { recursive: true });
    await writeFile(path.join(root, 'assets/icon.png'), frames[count]);
    await writeFile(path.join(root, 'assets/icon.ico'), Buffer.concat([directory, ...frames.slice(0, count)]));
    console.log(`BoardPilot icons: 512px PNG and ICO with ${sizes.slice(0, count).join(', ')}px frames.`);
    window.destroy();
    app.quit();
  }).catch((error) => { console.error(error); app.exit(1); });
}
