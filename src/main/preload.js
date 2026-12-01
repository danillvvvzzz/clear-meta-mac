const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('clearMeta', {
  getBootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  scanMediaPaths: (paths) => ipcRenderer.invoke('media:scanPaths', paths),
  processFile: (filePath, options) => ipcRenderer.invoke('media:processFile', filePath, options),
  inspectMetadata: (filePath) => ipcRenderer.invoke('media:inspectMetadata', filePath),
  revealInFolder: (filePath) => ipcRenderer.invoke('shell:revealInFolder', filePath),
  openFolder: (dirPath) => ipcRenderer.invoke('shell:openFolder', dirPath),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return file?.path || '';
    }
  },
});
