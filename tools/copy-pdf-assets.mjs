import { cp, mkdir } from 'node:fs/promises';
await mkdir('dist/pdf-assets', { recursive: true });
for (const name of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) await cp(`node_modules/pdfjs-dist/${name}`, `dist/pdf-assets/${name}`, { recursive: true });
await cp('node_modules/pdfjs-dist/web/images', 'dist/pdf-assets/images', { recursive: true });
await cp('LICENSES', 'dist/licenses', { recursive: true });
await cp('node_modules/pdfjs-dist/LICENSE', 'dist/licenses/pdfjs-dist.txt');
await cp('assets/icon.png', 'dist/icon.png');
