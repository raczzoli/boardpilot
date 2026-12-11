import { _electron as electron, type ElectronApplication } from '@playwright/test';

/** Exercise installed packages with the sandbox enabled, including in Linux CI. */
export function launchDesktop(env: Record<string, string>, executablePath = process.env.R89_EXECUTABLE) {
  // Some CI runners have no GPU. Opt into software WebGL only for this test run.
  const args = env.R89_SOFTWARE_GL === '1'
    ? ['--use-gl=angle', process.platform === 'darwin' ? '--use-angle=swiftshader-webgl' : '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];
  if (!executablePath) args.push('.');
  return electron.launch({ ...(executablePath ? { executablePath } : {}), args, env, chromiumSandbox: true });
}

/** Keep desktop layouts independent of the host monitor's size and DPI. */
export async function desktopPage(app: ElectronApplication) {
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1600, height: 1000 });
  return page;
}

/** Original one-page schematic with a searchable component reference. */
export function simpleSchematic() {
  const content = 'BT /F1 20 Tf 40 100 Td (U1) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 180] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((value, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${value}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
}
