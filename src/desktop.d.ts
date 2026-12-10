export interface DesktopFile {
  path: string;
  name: string;
  size: number;
  modified: number;
  extension: string;
}
export interface DesktopPayload extends DesktopFile { data: Uint8Array; hash: string }
export interface BoardOpen { files: DesktopPayload[]; candidates: DesktopFile[] }
export interface LibraryEntry extends DesktopFile { root: string }
declare global {
  interface Window {
    r89?: {
      pickBoard(): Promise<BoardOpen | null>;
      pickPdf(): Promise<DesktopPayload | null>;
      pickImage(): Promise<DesktopPayload | null>;
      restoreImage(id: string, side: 1 | 2): Promise<DesktopPayload | null>;
      readPdf(path: string): Promise<DesktopPayload>;
      openLibrary(path: string): Promise<BoardOpen | { pdf: DesktopPayload }>;
      recent(): Promise<{ path: string; opened: number }[]>;
      openRecent(path: string): Promise<BoardOpen>;
      searchLibrary(query: string): Promise<LibraryEntry[]>;
      libraryRoots(): Promise<{ path: string; scanned: number }[]>;
      pdfIndexFiles(): Promise<(LibraryEntry & { indexedPages: number })[]>;
      savePdfIndex(path: string, modified: number, pages: string[]): Promise<void>;
      findInSchematics(query: string): Promise<{ path: string; page: number; text: string }[]>;
      scanLibrary(root?: string): Promise<{ count: number; root: string; warnings: string[] } | null>;
      cancelScan(): Promise<void>;
      loadWorkspace(id: string): Promise<unknown>;
      saveWorkspace(id: string, value: unknown): Promise<void>;
      restorePdf(id: string): Promise<DesktopPayload | null>;
      exportWorkspace(value: unknown): Promise<boolean>;
      importWorkspace(): Promise<unknown>;
      onOpened(cb: (data: BoardOpen) => void): () => void;
      onScanProgress(cb: (data: { count: number; root: string }) => void): () => void;
    };
  }
}
