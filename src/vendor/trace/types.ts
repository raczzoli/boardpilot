export interface ParseIssue { key: string; params?: Record<string, unknown> }
export type BoardSide = 'top' | 'bottom' | 'both';
export type ViewSide = 'top' | 'bottom';
export interface Point { x: number; y: number }
export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }
export interface BoardPin extends Point {
  /** Session-local handle (numbered by the parser); never persist it. Notes use the (reference, pin number) keys of note-keys.ts. */
  id: string;
  componentId: string;
  number: string;
  /** True when the file gives this pad no number and `number` is a placeholder made by the importer; such a number is not an identity. */
  numberGenerated?: true;
  name: string;
  net: string;
  side: BoardSide;
  radius: number;
  shape: 'round' | 'rect' | 'square';
  width?: number;
  height?: number;
  /** Counter-clockwise degrees in canonical Y-up coordinates; dimensions remain local. */
  rotation?: number;
}
export interface BoardComponent {
  /** Session-local handle (numbered by the parser); never persist it. Notes use the reference keys of note-keys.ts. */
  id: string;
  ref: string;
  /** True when the file gives this component no reference designator and `ref` is a placeholder made by the importer; such a reference is not an identity. */
  refGenerated?: true;
  value: string;
  package: string;
  side: BoardSide;
  bounds: Bounds;
  position: Point;
  rotation: number;
  pinIds: string[];
  outline: Point[];
}
export interface BoardNet { id: string; name: string; pinIds: string[] }
export interface Board {
  name: string;
  format: string;
  units: 'mm';
  components: BoardComponent[];
  pins: BoardPin[];
  nets: BoardNet[];
  outline: Point[];
  bounds: Bounds;
  /** Structured, so the info dialog is rendered in the language active at that moment. */
  warnings: ParseIssue[];
  /** Present only when shortened BDV or ASC component/pin headers can change the earlier reader's positional component/pin ids. */
  legacyPositionalNotesUnsafe?: true;
  /** Copper and drill data (ODB++ only today). Absent when the file has none; drawn by the board view (board-copper.ts). Same mm frame as components and pins. */
  copper?: BoardCopper;
}
/** Copper pads, track lines and arcs of the top and bottom copper layers, and drilled holes. Pours and text are not read. */
export interface BoardCopper {
  pads: CopperPad[];
  lines: CopperLine[];
  arcs: CopperArc[];
  holes: DrillHole[];
}
export type CopperSide = 'top' | 'bottom';
export interface CopperPad {
  side: CopperSide;
  x: number;
  y: number;
  shape: 'round' | 'square' | 'rect' | 'oval';
  /** Size along the pad's own axes before rotation, mm (a round pad has equal width and height: its diameter). */
  width: number;
  height: number;
  /**
   * Counter-clockwise degrees in canonical Y-up coordinates (the pin convention). The file's angle is clockwise and its mirror is applied
   * after the turn; the parser folds both in (odbpp-copper.ts traceAngle) and does not rotate or mirror the shape itself.
   */
  rotation: number;
  /** The file marks the pad as mirrored (ODB++ orientation code 9). */
  mirrored: boolean;
}
export interface CopperLine { side: CopperSide; x1: number; y1: number; x2: number; y2: number; width: number }
export interface CopperArc { side: CopperSide; x1: number; y1: number; x2: number; y2: number; cx: number; cy: number; width: number; clockwise: boolean }
export interface DrillHole {
  x: number;
  y: number;
  shape: 'round' | 'oval';
  /** Diameter (round) or slot width and length (oval), mm. */
  width: number;
  height: number;
  /** Counter-clockwise degrees, as CopperPad.rotation (slots only; a round hole does not turn). */
  rotation: number;
  /** From the tools file: plated, non-plated, via (a plated via), or unknown when the tools of this size disagree or none matches. */
  plating: 'plated' | 'non-plated' | 'via' | 'unknown';
}
