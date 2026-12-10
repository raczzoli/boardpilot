import { useState } from 'preact/hooks';
import { Image } from 'lucide-preact';
import { secondaryViewer, viewer } from '../app/actions';
import { store, toast, useStore } from '../app/store';
import { Button, Dialog } from '../app/components/ui';
import { viewMatrix, worldToScreen, type View } from '../render/camera';
import type { DesktopPayload } from '../desktop';
import { errorText, persistWorkspace, workbench, type BoardPhoto } from './state';

const images = new Map<number, { key: string; bitmap: ImageBitmap | null }>();
const imageKey = (side: number) => `${workbench.get().boardId}:${workbench.get().workspace?.photos?.[side === 1 ? '1' : '2']?.path ?? ''}`;
export async function cacheBoardPhoto(side: 1 | 2, file: DesktopPayload) {
  const boardId = workbench.get().boardId;
  const blob = new Blob([new Uint8Array(file.data)]);
  const bitmap = await createImageBitmap(blob);
  if (boardId !== workbench.get().boardId) { bitmap.close(); throw new Error('The active board changed. Select the photograph again.'); }
  if (bitmap.width * bitmap.height > 32_000_000) { bitmap.close(); throw new Error('Use a photograph below 32 megapixels.'); }
  images.get(side)?.bitmap?.close();
  images.set(side, { key: `${workbench.get().boardId}:${file.path}`, bitmap });
  return { width: bitmap.width, height: bitmap.height };
}
function decorate(ctx: CanvasRenderingContext2D, dpr: number, view: View, side: 1 | 2) {
  const workspace = workbench.get().workspace;
  if (!workspace) return;
  ctx.save();
  const photo = workspace.photos?.[side === 1 ? '1' : '2'];
  const cached = images.get(side);
  if (photo?.visible && cached?.key === imageKey(side) && cached.bitmap) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = photo.opacity;
    ctx.transform(...viewMatrix(view));
    ctx.translate(photo.x, photo.y); ctx.rotate(photo.rotation * Math.PI / 180);
    ctx.scale(photo.mirror ? -1 : 1, -1);
    ctx.drawImage(cached.bitmap, -photo.width / 2, -photo.height / 2, photo.width, photo.height);
  }
  ctx.restore(); ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.font = '12px sans-serif';
  for (const note of store.get().prefs.showAnnotations ? workspace.records : []) {
    const position = note.position;
    if (!position || position.side && !(position.side & side)) continue;
    const [x, y] = worldToScreen(view, position.x, position.y);
    if (x < -40 || y < -40 || x > view.width + 40 || y > view.height + 40) continue;
    ctx.fillStyle = '#e8b04a'; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    const label = `${note.target}${note.voltage ? ` · ${note.voltage} V` : ''}${note.diode ? ` · diode ${note.diode} V` : ''}${!note.voltage && !note.diode ? ` · ${note.text.slice(0, 40)}` : ''}`.slice(0, 100);
    const width = Math.min(380, ctx.measureText(label).width + 12);
    ctx.fillStyle = '#18222eea'; ctx.fillRect(x + 7, y - 10, width, 20);
    ctx.fillStyle = '#ffe1a6'; ctx.fillText(label, x + 12, y + 4, width - 10);
  }
  ctx.restore();
}
export function initBoardDecorations() {
  viewer.decorate = secondaryViewer.decorate = decorate;
  const sync = () => {
    for (const side of [1, 2] as const) {
      const key = imageKey(side), photo = workbench.get().workspace?.photos?.[side === 1 ? '1' : '2'];
      if (images.get(side)?.key !== key) {
        images.get(side)?.bitmap?.close(); images.set(side, { key, bitmap: null });
        if (photo?.path && window.r89) void window.r89.restoreImage(workbench.get().boardId, side).then(async (file) => {
          if (!file || imageKey(side) !== key) return;
          const bitmap = await createImageBitmap(new Blob([new Uint8Array(file.data)]));
          if (imageKey(side) !== key || bitmap.width * bitmap.height > 32_000_000) { bitmap.close(); return; }
          images.set(side, { key, bitmap }); viewer.requestRender(); secondaryViewer.requestRender();
        }).catch((e) => toast(`Photo unavailable: ${errorText(e)}`));
      }
    }
    viewer.requestRender(); secondaryViewer.requestRender();
  };
  const unsubscribe = workbench.subscribe(sync);
  sync();
  return () => { unsubscribe(); viewer.decorate = secondaryViewer.decorate = null; for (const image of images.values()) image.bitmap?.close(); images.clear(); };
}
export function BoardPhotoDialog() {
  const workspace = useStore(workbench, (s) => s.workspace);
  const [side, setSide] = useState<1 | 2>(viewer.opts.side);
  const [error, setError] = useState('');
  const model = store.get().board?.model;
  if (!workspace || !model) return null;
  const photo = workspace.photos?.[side === 1 ? '1' : '2'];
  const update = (patch: Partial<BoardPhoto>) => { if (photo) persistWorkspace({ photos: { ...workspace.photos, [side]: { ...photo, ...patch } } }); };
  const pick = async () => {
    try {
      const file = await window.r89?.pickImage();
      if (!file) return;
      const size = await cacheBoardPhoto(side, file), b = model.bounds;
      const width = b.maxX - b.minX;
      persistWorkspace({ photos: { ...workspace.photos, [side]: { path: file.path, x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, width, height: width * size.height / size.width, rotation: 0, mirror: false, opacity: 0.45, visible: true } } });
      setError('');
    } catch (e) { setError(errorText(e)); }
  };
  return <Dialog title="Board photographs" icon={<Image size={19} />} onClose={() => workbench.set({ panel: null })}>
    <div class="r89-dialog-body"><p>Align a photograph with the board. Positions and sizes use the board's native {model.units.unit} units. Settings are saved for each side.</p>
      <div class="flex gap-2"><Button variant={side === 1 ? 'solid' : 'outline'} onClick={() => { setSide(1); viewer.setOptions({ side: 1 }); }}>Top</Button><Button variant={side === 2 ? 'solid' : 'outline'} onClick={() => { setSide(2); viewer.setOptions({ side: 2 }); }}>Bottom</Button><Button disabled={!window.r89} onClick={pick}>Choose photograph</Button></div>
      {photo && <><p class="text-muted truncate">{photo.path}</p><div class="r89-measurements">{(['x', 'y', 'width', 'height', 'rotation'] as const).map((field) => <label key={field}>{field}<input class="r89-input" type="number" step="any" value={photo[field]} onInput={(e) => { const n = Number(e.currentTarget.value); if (Number.isFinite(n) && (!['width', 'height'].includes(field) || n > 0)) update({ [field]: n }); }} /></label>)}</div>
        <label>Opacity<input aria-label="Photograph opacity" type="range" min="0" max="1" step="0.05" value={photo.opacity} onInput={(e) => update({ opacity: Number(e.currentTarget.value) })} /></label>
        <div class="flex gap-4"><label><input type="checkbox" checked={photo.visible} onChange={(e) => update({ visible: e.currentTarget.checked })} /> Show photograph</label><label><input type="checkbox" checked={photo.mirror} onChange={(e) => update({ mirror: e.currentTarget.checked })} /> Mirror photograph</label></div>
        <Button onClick={() => { const next = { ...workspace.photos }; delete next[side === 1 ? '1' : '2']; persistWorkspace({ photos: next }); }}>Remove photograph</Button></>}
      {error && <p role="alert" class="text-err">{error}</p>}
    </div>
  </Dialog>;
}
