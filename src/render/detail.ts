/** Via detail uses CSS pixels, independent of board units and display DPI. */
export const VIA_FADE_START = 2;
export const VIA_FADE_END = 6;
export const VIA_SELECTED_RADIUS = 1.8;
export const VIA_SELECTED_HALO = 0.65;

export function viaOpacity(diameterPx: number, highlighted = false): number {
  if (highlighted) return 1;
  const t = Math.max(0, Math.min(1, (diameterPx - VIA_FADE_START) / (VIA_FADE_END - VIA_FADE_START)));
  return t * t * (3 - 2 * t);
}
