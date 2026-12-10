import { useMemo, useState } from 'preact/hooks';
import { GitFork } from 'lucide-preact';
import { select, setPrefs, store } from '../app/store';
import { selectNet, selectPart } from '../app/actions';
import { Button, Dialog } from '../app/components/ui';
import { networkLinks } from '../model/network-links';
import { workbench } from './state';

export function NetworkLinksDialog() {
  const { board, sel } = store.get();
  const initial = board ? sel.kind === 'net' ? sel.index : sel.kind === 'pin' ? board.model.pins.net[sel.index] : sel.kind === 'part' ? board.model.pins.net[board.model.parts.pinStart[sel.index]] : 0 : 0;
  const [start, setStart] = useState(initial < 0 ? 0 : initial);
  const [depth, setDepth] = useState(2);
  const [maxOhms, setMaxOhms] = useState(1);
  const [diodes, setDiodes] = useState(false);
  const [shunts, setShunts] = useState(true);
  const [style, setStyle] = useState<'tree' | 'fan'>(store.get().prefs.netStyle);
  const result = useMemo(() => board ? networkLinks(board.model, start, { depth, maxOhms, diodes, shunts }) : null, [board, start, depth, maxOhms, diodes, shunts]);
  if (!board || !result) return null;
  const m = board.model;
  const highlight = () => {
    selectNet(start);
    const anchor = sel.kind === 'pin' && m.pins.net[sel.index] === start ? sel.index : -1;
    select({ kind: anchor >= 0 ? 'pin' : 'net', index: anchor >= 0 ? anchor : start, multi: result.parts, nets: result.nets.filter((n) => n !== start) });
    setPrefs({ showRatsnest: true, netStyle: style });
    workbench.set({ panel: null });
  };
  return <Dialog title="Trace linked networks" icon={<GitFork size={19} />} wide onClose={() => workbench.set({ panel: null })}>
    <div class="r89-dialog-body"><p>Follow connectivity through fuses, inductors, jumpers and resistors with known values. Lines represent inferred connections, not routed copper or current flow.</p>
      <label>Starting net<select class="r89-input w-full" value={start} onChange={(e) => setStart(Number(e.currentTarget.value))}>{m.nets.name.map((name, i) => <option value={i} key={i}>{name}</option>)}</select></label>
      <div class="r89-measurements"><label>Link depth<input class="r89-input" type="number" min="0" max="6" value={depth} onInput={(e) => setDepth(Number(e.currentTarget.value))} /></label><label>Maximum resistance (Ω)<input class="r89-input" type="number" min="0" step="0.1" value={maxOhms} onInput={(e) => setMaxOhms(Number(e.currentTarget.value))} /></label><label>Connection lines<select class="r89-input" value={style} onChange={(e) => setStyle(e.currentTarget.value as 'tree' | 'fan')}><option value="tree">Minimum spanning tree</option><option value="fan">Fan from selected pin</option></select></label></div>
      <div class="flex gap-4"><label><input type="checkbox" checked={shunts} onChange={(e) => setShunts(e.currentTarget.checked)} /> Include four-pad shunts</label><label><input type="checkbox" checked={diodes} onChange={(e) => setDiodes(e.currentTarget.checked)} /> Include two-pin diodes</label></div>
      <p>{result.nets.length} nets through {result.parts.length} link components{result.truncated ? ' · limit reached' : ''}. Ground and no-connect nets are excluded; unknown resistor values are skipped.</p>
      <div class="r89-library-list">{result.edges.map((edge) => <div key={edge.part} class="r89-library-row"><Button variant="ghost" onClick={() => { selectPart(edge.part); workbench.set({ panel: null }); }}>{m.parts.name[edge.part]}</Button><span>{m.nets.name[edge.from]} → {m.nets.name[edge.to]}</span><small>Level {edge.depth}</small></div>)}</div>
      <Button variant="solid" onClick={highlight}>Highlight linked networks</Button>
    </div>
  </Dialog>;
}
