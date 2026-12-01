const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { ExifTool } = require('exiftool-vendored');

function resolveFfmpegPath() {
  let staticPath = null;
  try {
    staticPath = require('ffmpeg-static');
  } catch {
    staticPath = null;
  }

  const candidates = [];
  if (staticPath) {
    if (staticPath.includes('app.asar')) {
      candidates.push(staticPath.replace('app.asar', 'app.asar.unpacked'));
    }
    candidates.push(staticPath);
  }

  if (process.platform === 'darwin') {
    candidates.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg');
  }

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'ffmpeg';
}

function createExifTool() {
  return new ExifTool({
    taskTimeoutMillis: 30000,
    ignoreMinorErrors: true,
  });
}

function detectVideoToolbox(ffmpegPath) {
  if (process.platform !== 'darwin') {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    execFile(ffmpegPath, ['-hide_banner', '-encoders'], { timeout: 5000 }, (err, stdout) => {
      if (err || !stdout) {
        resolve(false);
        return;
      }
      resolve(stdout.includes('h264_videotoolbox'));
    });
  });
}

module.exports = {
  resolveFfmpegPath,
  createExifTool,
  detectVideoToolbox,
};
