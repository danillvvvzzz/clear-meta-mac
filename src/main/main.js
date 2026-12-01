const path = require('path');
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const {
  DEVICE_PROFILES,
  DATE_PRESETS,
  DEFAULT_OPTIONS,
} = require('../shared/presets');
const { TRANSLATIONS } = require('../shared/i18n');
const { resolveFfmpegPath, createExifTool, detectVideoToolbox } = require('./binaries');
const { MediaProcessor, scanMediaPaths } = require('./processor');

let mainWindow = null;
let exiftoolInstance = null;
let processorInstance = null;
let capabilitiesLabel = 'ExifTool + FFmpeg';

async function initBackend() {
  const ffmpegPath = resolveFfmpegPath();
  const hasVideoToolbox = await detectVideoToolbox(ffmpegPath);
  exiftoolInstance = createExifTool();
  processorInstance = new MediaProcessor({
    ffmpegPath,
    exiftool: exiftoolInstance,
    hasVideoToolbox,
  });

  if (process.platform === 'darwin') {
    capabilitiesLabel = hasVideoToolbox
      ? 'macOS VideoToolbox + ExifTool'
      : 'macOS x264 + ExifTool';
  } else {
    capabilitiesLabel = 'FFmpeg + ExifTool';
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 790,
    minWidth: 960,
    minHeight: 660,
    backgroundColor: '#0f1116',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
}

ipcMain.handle('app:bootstrap', () => ({
  presets: {
    deviceProfiles: DEVICE_PROFILES,
    datePresets: DATE_PRESETS,
  },
  defaultOptions: DEFAULT_OPTIONS,
  translations: TRANSLATIONS,
  capabilitiesLabel,
}));

ipcMain.handle('dialog:pickFiles', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Media Files',
        extensions: [
          'mp4',
          'mov',
          'm4v',
          'mkv',
          'avi',
          'webm',
          'jpg',
          'jpeg',
          'png',
          'webp',
          'heic',
          'heif',
          'tif',
          'tiff',
        ],
      },
    ],
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('dialog:pickFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('media:scanPaths', (_event, paths) => scanMediaPaths(paths));

ipcMain.handle('media:processFile', (_event, filePath, options) =>
  processorInstance.processFile(filePath, options)
);

ipcMain.handle('media:inspectMetadata', (_event, filePath) =>
  processorInstance.inspectMetadata(filePath)
);

ipcMain.handle('shell:revealInFolder', (_event, filePath) => {
  if (filePath) shell.showItemInFolder(filePath);
});

ipcMain.handle('shell:openFolder', (_event, dirPath) => {
  if (dirPath) shell.openPath(dirPath);
});

app.whenReady().then(async () => {
  await initBackend();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async () => {
  if (exiftoolInstance && !exiftoolInstance.ended) {
    try {
      await exiftoolInstance.end();
    } catch {
      // Ignore cleanup errors on exit
    }
  }
});
