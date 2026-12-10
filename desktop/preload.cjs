const { contextBridge, ipcRenderer } = require('electron');
const invoke = (name) => (...args) => ipcRenderer.invoke('r89:' + name, ...args);
const subscribe = (channel) => (callback) => {
  const handler = (_event, data) => callback(data);
  ipcRenderer.on('r89:' + channel, handler);
  return () => ipcRenderer.removeListener('r89:' + channel, handler);
};
contextBridge.exposeInMainWorld('r89', Object.freeze({
  pickBoard: invoke('pick-board'), pickPdf: invoke('pick-pdf'), readPdf: invoke('read-pdf'),
  pickImage: invoke('pick-image'), restoreImage: invoke('restore-image'),
  openLibrary: invoke('open-library'), recent: invoke('recent'), openRecent: invoke('open-recent'),
  searchLibrary: invoke('library-search'), libraryRoots: invoke('library-roots'), scanLibrary: invoke('scan-library'), cancelScan: invoke('cancel-scan'),
  loadWorkspace: invoke('load-workspace'), saveWorkspace: invoke('save-workspace'), restorePdf: invoke('restore-pdf'),
  exportWorkspace: invoke('export-workspace'), importWorkspace: invoke('import-workspace'),
  onOpened: subscribe('opened'), onScanProgress: subscribe('scan-progress'),
  pdfIndexFiles: invoke('pdf-index-files'), savePdfIndex: invoke('save-pdf-index'), findInSchematics: invoke('find-in-schematics'),
}));
