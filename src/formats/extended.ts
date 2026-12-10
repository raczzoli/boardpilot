/** MIT parsers from TRACE, adapted to the common R89 rendering model. See docs/UPSTREAM.md. */
import { BoardBuilder } from '../model/builder';
import { SIDE_BOTH, SIDE_BOTTOM, SIDE_TOP, SHAPE_CIRCLE, SHAPE_RECT } from '../model/types';
import { ParseError } from '../io/bytes';
import { parseEagle } from '../vendor/trace/formats/eagle';
import { looksAscii, parseAltium } from '../vendor/trace/formats/altium';
import { parseEasyedaStd, sniffEasyedaStd } from '../vendor/trace/formats/easyeda-std';
import { parseEasyedaPro, sniffEasyedaPro } from '../vendor/trace/formats/easyeda-pro';
import { parseIpc2581, sniffIpc2581 } from '../vendor/trace/formats/ipc2581';
import { parseIpc356 } from '../vendor/trace/formats/ipc356';
import { sniffIpc356 } from '../vendor/trace/formats/ipc356-reader';
import { parseHyperlynx, sniffHyperlynx } from '../vendor/trace/formats/hyperlynx';
import { parseOdbpp, sniffOdbpp } from '../vendor/trace/formats/odbpp';
import type { BoardParser } from '../vendor/trace/formats/common';
import type { BoardSide, ParseIssue, Point } from '../vendor/trace/types';
import type { FormatModule } from './types';

const side = (s: BoardSide) => s === 'top' ? SIDE_TOP : s === 'bottom' ? SIDE_BOTTOM : SIDE_BOTH;
function segments(points: Point[]) {
  return points.flatMap((p, i) => { const q = points[(i + 1) % points.length]; return [p.x, p.y, q.x, q.y]; });
}
function diagnostic(issue: ParseIssue): string {
  if (typeof issue.params?.message === 'string') return issue.params.message;
  const messages: Record<string, string> = {
    'parse.warning.fallbackPads': `${issue.params?.count ?? 'Some'} pads have estimated sizes.`,
    'parse.warning.fallbackComponents': `${issue.params?.count ?? 'Some'} component bodies are estimated from their pins.`,
    'parse.warning.noNets': 'No named nets in this file.',
    'parse.warning.boardCutouts': 'Only the largest board contour is shown; additional cutouts are omitted.',
    'parse.warning.missingBoardOutline': 'No board outline in this file; the boundary is estimated from components.',
  };
  return messages[issue.key] ?? `${issue.key}: ${JSON.stringify(issue.params ?? {})}`;
}
function adapt(id: string, name: string, extensions: string[], parser: BoardParser, detect: FormatModule['detect']): FormatModule {
  return {
    id, name, extensions, status: 'partial', detect,
    summary: 'Components, pins, nets and outlines. Synthetic fixtures tested; see format coverage for variant limits.',
    parse(ctx) {
      const board = parser({ name: ctx.file.name, data: ctx.file.bytes, companions: Object.fromEntries(ctx.siblings.map((f) => [f.name, f.bytes])) });
      if (!board) throw new ParseError('format', `The file is not a supported ${name} board.`);
      const b = new BoardBuilder();
      b.units = { unit: 'mm', toMm: 1, assumed: false };
      const ids = new Map<string, number>();
      for (const p of board.components) ids.set(p.id, b.addPart({ name: p.ref, side: side(p.side), value: p.value, footprint: p.package, x: p.position.x, y: p.position.y, rot: p.rotation, bbox: [p.bounds.minX, p.bounds.minY, p.bounds.maxX, p.bounds.maxY], body: segments(p.outline) }));
      for (const pin of board.pins) b.addPin({ part: ids.get(pin.componentId) ?? -1, x: pin.x, y: pin.y, number: pin.number, name: pin.name, net: pin.net, side: side(pin.side), w: pin.width ?? pin.radius * 2, h: pin.height ?? pin.radius * 2, rot: pin.rotation, shape: pin.shape === 'round' ? SHAPE_CIRCLE : SHAPE_RECT });
      if (!board.warnings.some((w) => w.key === 'parse.warning.missingBoardOutline')) b.addOutlinePolyline(board.outline.flatMap((p) => [p.x, p.y]), true);
      for (const warning of board.warnings) b.warn(warning.key, diagnostic(warning));
      b.info('import.scope', 'This importer reads boardview geometry and connectivity. Copper fills and routing are not imported.');
      return b.finish({ fileName: ctx.file.name, fileSize: ctx.file.bytes.length, formatId: id, formatName: name, variant: board.format, extraFiles: ctx.siblings.map((f) => f.name) });
    },
  };
}
export const extendedFormats: FormatModule[] = [
  adapt('hyperlynx', 'HyperLynx', ['hyp'], parseHyperlynx, (_s, f) => { const s = sniffHyperlynx(f.bytes); return s.confidence >= 0.5 ? s : null; }),
  adapt('odbpp', 'ODB++', ['zip', 'tar', 'tgz', 'gz', 'z'], parseOdbpp, (_s, f) => { const s = sniffOdbpp(f.bytes); return s ? { confidence: s.confidence, reason: s.detail } : null; }),
  adapt('eagle', 'EAGLE XML', ['brd', 'xml'], parseEagle, (s) => /<eagle\b/i.test(s.headText) ? { confidence: 0.99, reason: 'EAGLE XML root' } : null),
  adapt('altium', 'Altium PcbDoc', ['pcbdoc', 'pcb'], parseAltium, (s, f) => looksAscii(f.bytes) ? { confidence: 0.99, reason: 'Altium ASCII records' } : s.head[0] === 0xd0 && s.head[1] === 0xcf && s.ext === 'pcbdoc' ? { confidence: 0.9, reason: 'PcbDoc compound document' } : null),
  adapt('easyeda-std', 'EasyEDA Standard', ['json'], parseEasyedaStd, (_s, f) => sniffEasyedaStd(f.bytes, f.name)),
  adapt('easyeda-pro', 'EasyEDA Pro', ['epcb', 'epro', 'zip'], parseEasyedaPro, (_s, f) => sniffEasyedaPro(f.bytes, f.name)),
  adapt('ipc2581', 'IPC-2581', ['xml', 'ipc', 'ipc2581'], parseIpc2581, (_s, f) => { const s = sniffIpc2581(f.bytes); return s ? { confidence: s.confidence, reason: 'IPC-2581 XML signature' } : null; }),
  adapt('ipc356', 'IPC-D-356', ['ipc', 'ipc356', '356', 'net'], parseIpc356, (_s, f) => { const s = sniffIpc356(f.bytes); return s.confidence >= 0.5 ? s : null; }),
];
