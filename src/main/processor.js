const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const {
  DEVICE_PROFILES,
  DEFAULT_OPTIONS,
  getMediaKind,
  resolveTargetDate,
  formatExifDate,
  formatIsoUtcDate,
  buildOutputFilename,
  generateUniqueHex,
} = require('../shared/presets');

function runExecFile(bin, args, timeoutMs = 10 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const detail = (stderr || stdout || err.message || '').trim();
          reject(new Error(detail.split(/\r?\n/).slice(-5).join(' | ') || err.message));
          return;
        }
        resolve({ stdout, stderr });
      }
    );
  });
}

function computeSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function ensureUniqueOutputPath(targetDir, filename) {
  fs.mkdirSync(targetDir, { recursive: true });
  const ext = path.extname(filename);
  const stem = path.basename(filename, ext);
  let candidate = path.join(targetDir, filename);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(targetDir, `${stem}_${counter}${ext}`);
    counter += 1;
  }
  return candidate;
}

function scanMediaPaths(inputPaths) {
  const results = [];
  const seen = new Set();

  function walk(targetPath) {
    if (!targetPath || seen.has(targetPath)) return;
    let stat;
    try {
      stat = fs.statSync(targetPath);
    } catch {
      return;
    }

    const base = path.basename(targetPath);
    if (base.startsWith('.')) return;

    if (stat.isDirectory()) {
      if (base === 'cleaned') return;
      let entries = [];
      try {
        entries = fs.readdirSync(targetPath);
      } catch {
        return;
      }
      entries.sort().forEach((entry) => walk(path.join(targetPath, entry)));
      return;
    }

    if (!stat.isFile()) return;
    const kind = getMediaKind(targetPath);
    if (!kind) return;

    seen.add(targetPath);
    results.push({
      path: targetPath,
      name: base,
      size: stat.size,
      kind,
    });
  }

  for (const p of inputPaths || []) {
    walk(p);
  }
  return results;
}

function jpgQualityToQscale(quality) {
  const q = Math.max(80, Math.min(100, Number(quality) || 95));
  if (q >= 98) return '1';
  if (q >= 93) return '2';
  if (q >= 88) return '3';
  return '4';
}

function buildExifTagsForImage(profile, targetDate, fakeHash) {
  const tags = {};
  const exifDate = formatExifDate(targetDate);
  if (profile && profile.make) {
    tags.Make = profile.make;
    tags.Model = profile.model;
    tags.Software = profile.software;
    tags.LensMake = profile.lensMake;
    tags.LensModel = profile.lensModel;
    tags.FocalLength = profile.focalLength;
    tags.FocalLengthIn35mmFormat = profile.focalLengthIn35mm;
    tags.FNumber = profile.fNumber;
    tags.DateTimeOriginal = exifDate;
    tags.CreateDate = exifDate;
    tags.ModifyDate = exifDate;
  } else if (fakeHash) {
    tags.DateTimeOriginal = exifDate;
    tags.CreateDate = exifDate;
  }
  if (fakeHash) {
    tags.ImageUniqueID = generateUniqueHex(16);
  }
  return tags;
}

function buildExifTagsForVideo(profile, targetDate, fakeHash) {
  const tags = {};
  const exifDate = formatExifDate(targetDate);
  if (profile && profile.make) {
    tags.Make = profile.make;
    tags.Model = profile.model;
    tags.LensModel = profile.videoLensModel;
    tags.CreateDate = exifDate;
    tags.ModifyDate = exifDate;
    tags.DateTimeOriginal = exifDate;
    tags['QuickTime:Make'] = profile.make;
    tags['QuickTime:Model'] = profile.model;
    tags['QuickTime:Software'] = profile.software;
    tags['Keys:Make'] = profile.make;
    tags['Keys:Model'] = profile.model;
    tags['Keys:CreationDate'] = formatIsoUtcDate(targetDate);
  }
  if (fakeHash) {
    tags.UserComment = generateUniqueHex(16);
  }
  return tags;
}

class MediaProcessor {
  constructor({ ffmpegPath, exiftool, hasVideoToolbox = false }) {
    this.ffmpegPath = ffmpegPath;
    this.exiftool = exiftool;
    this.hasVideoToolbox = hasVideoToolbox;
  }

  resolveOutputDir(inputPath, opts) {
    if (opts.outputMode === 'custom' && opts.customOutputDir) {
      return opts.customOutputDir;
    }
    return path.join(path.dirname(inputPath), 'cleaned');
  }

  async processImage(inputPath, opts, targetDate) {
    const inputExt = path.extname(inputPath).toLowerCase();
    const shouldConvertToJpg =
      opts.pngToJpg && inputExt !== '.jpg' && inputExt !== '.jpeg';
    const targetExt = shouldConvertToJpg ? '.jpg' : inputExt === '.jpeg' ? '.jpg' : inputExt;

    const outputDir = this.resolveOutputDir(inputPath, opts);
    const filename = buildOutputFilename(inputPath, targetExt, opts.renameMode, targetDate);
    const outputPath = ensureUniqueOutputPath(outputDir, filename);

    const needsPixelReencode =
      shouldConvertToJpg || opts.antiAi || opts.deepClean || opts.fakeHash;

    if (needsPixelReencode) {
      const args = [
        '-y',
        '-i',
        inputPath,
        '-map_metadata',
        '-1',
        '-frames:v',
        '1',
      ];
      if (targetExt === '.jpg') {
        args.push('-q:v', jpgQualityToQscale(opts.jpgQuality), '-pix_fmt', 'yuvj420p');
      }
      args.push(outputPath);

      try {
        await runExecFile(this.ffmpegPath, args);
      } catch (err) {
        if (process.platform === 'darwin' && (inputExt === '.heic' || inputExt === '.heif') && targetExt === '.jpg') {
          await runExecFile('sips', ['-s', 'format', 'jpeg', inputPath, '--out', outputPath]);
        } else {
          throw err;
        }
      }
    } else {
      fs.copyFileSync(inputPath, outputPath);
    }

    if (opts.deepClean || opts.antiAi) {
      await this.exiftool.write(outputPath, {}, ['-all=', '-overwrite_original']);
    }

    const profile = DEVICE_PROFILES[opts.deviceProfile] || DEVICE_PROFILES.none;
    const tags = buildExifTagsForImage(profile, targetDate, opts.fakeHash);
    if (Object.keys(tags).length > 0) {
      await this.exiftool.write(outputPath, tags, ['-overwrite_original']);
    }

    if (opts.syncFileTimestamps) {
      fs.utimesSync(outputPath, targetDate, targetDate);
    }

    const stat = fs.statSync(outputPath);
    const sha256 = await computeSha256(outputPath);

    return {
      outputPath,
      outputName: path.basename(outputPath),
      outputDir,
      outputSize: stat.size,
      sha256,
      encoderUsed: needsPixelReencode ? 'ffmpeg-image' : 'exiftool',
    };
  }

  buildVideoFfmpegArgs(inputPath, outputPath, opts, profile, targetDate, useVideoToolbox) {
    const args = [
      '-y',
      '-i',
      inputPath,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-fflags',
      '+bitexact',
    ];

    let encoderLabel = 'copy';
    if (opts.reencodeVideo) {
      if (useVideoToolbox) {
        args.push('-c:v', 'h264_videotoolbox', '-q:v', '65', '-pix_fmt', 'yuv420p');
        encoderLabel = 'h264_videotoolbox';
      } else {
        args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p');
        encoderLabel = 'libx264';
      }
      args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '44100');
    } else {
      args.push('-c:v', 'copy', '-c:a', 'copy');
    }

    args.push('-movflags', '+faststart+use_metadata_tags');
    args.push('-metadata:s:v:0', `handler_name=${profile.videoHandlerVideo || 'VideoHandler'}`);
    args.push('-metadata:s:a:0', `handler_name=${profile.videoHandlerAudio || 'SoundHandler'}`);
    args.push('-metadata', `creation_time=${formatIsoUtcDate(targetDate)}`);

    if (profile.make) {
      args.push('-metadata', `make=${profile.make}`);
      args.push('-metadata', `model=${profile.model}`);
    }
    if (opts.fakeHash) {
      args.push('-metadata', `comment=${generateUniqueHex(16)}`);
    }

    args.push(outputPath);
    return { args, encoderLabel };
  }

  async processVideo(inputPath, opts, targetDate) {
    const outputDir = this.resolveOutputDir(inputPath, opts);
    const filename = buildOutputFilename(inputPath, '.mp4', opts.renameMode, targetDate);
    const outputPath = ensureUniqueOutputPath(outputDir, filename);
    const profile = DEVICE_PROFILES[opts.deviceProfile] || DEVICE_PROFILES.none;

    const wantVideoToolbox =
      opts.reencodeVideo &&
      ((opts.videoEncoder === 'auto' && this.hasVideoToolbox) ||
        (opts.videoEncoder === 'videotoolbox' && this.hasVideoToolbox));

    let { args, encoderLabel } = this.buildVideoFfmpegArgs(
      inputPath,
      outputPath,
      opts,
      profile,
      targetDate,
      wantVideoToolbox
    );

    try {
      await runExecFile(this.ffmpegPath, args);
    } catch (err) {
      if (wantVideoToolbox) {
        ({ args, encoderLabel } = this.buildVideoFfmpegArgs(
          inputPath,
          outputPath,
          opts,
          profile,
          targetDate,
          false
        ));
        await runExecFile(this.ffmpegPath, args);
      } else {
        throw err;
      }
    }

    const tags = buildExifTagsForVideo(profile, targetDate, opts.fakeHash);
    if (Object.keys(tags).length > 0) {
      await this.exiftool.write(outputPath, tags, ['-overwrite_original']);
    }

    if (opts.syncFileTimestamps) {
      fs.utimesSync(outputPath, targetDate, targetDate);
    }

    const stat = fs.statSync(outputPath);
    const sha256 = await computeSha256(outputPath);

    return {
      outputPath,
      outputName: path.basename(outputPath),
      outputDir,
      outputSize: stat.size,
      sha256,
      encoderUsed: encoderLabel,
    };
  }

  async processFile(inputPath, rawOptions = {}) {
    const opts = { ...DEFAULT_OPTIONS, ...rawOptions };
    const kind = getMediaKind(inputPath);
    if (!kind) {
      throw new Error(`Unsupported media file: ${path.basename(inputPath)}`);
    }
    const targetDate = resolveTargetDate(opts.datePreset, opts.customDate);
    if (kind === 'image') {
      return this.processImage(inputPath, opts, targetDate);
    }
    return this.processVideo(inputPath, opts, targetDate);
  }

  async inspectMetadata(filePath) {
    const tags = await this.exiftool.read(filePath);
    const sha256 = await computeSha256(filePath);
    const cleanedTags = {};
    for (const [k, v] of Object.entries(tags)) {
      if (k === 'errors' || k === 'warnings') continue;
      if (v && typeof v === 'object' && typeof v.rawValue === 'string') {
        cleanedTags[k] = v.rawValue;
      } else {
        cleanedTags[k] = v;
      }
    }
    return {
      file: path.basename(filePath),
      sha256,
      tags: cleanedTags,
    };
  }
}

module.exports = {
  MediaProcessor,
  scanMediaPaths,
  ensureUniqueOutputPath,
  computeSha256,
  buildExifTagsForImage,
  buildExifTagsForVideo,
};
