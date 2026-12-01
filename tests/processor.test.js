const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('zlib');
const { execFileSync, spawnSync } = require('node:child_process');
const { resolveFfmpegPath, createExifTool } = require('../src/main/binaries');
const {
  MediaProcessor,
  scanMediaPaths,
  computeSha256,
  buildExifTagsForImage,
  buildExifTagsForVideo,
} = require('../src/main/processor');
const { DEVICE_PROFILES } = require('../src/shared/presets');

function createTestPngWithAiChunks(destPath) {
  const width = 32;
  const height = 32;
  const raw = Buffer.alloc(height * (1 + width * 3), 120);
  for (let y = 0; y < height; y += 1) {
    raw[y * (1 + width * 3)] = 0;
  }

  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j += 1) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function chunk(type, data) {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = zlib.deflateSync(raw);
  const aiText = Buffer.from(
    'parameters\0a portrait photo, Steps: 30, Sampler: DPM++ 2M, Seed: 12345, ComfyUI workflow',
    'latin1'
  );
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('tEXt', aiText),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(destPath, png);
}

async function canRunExifToolLive() {
  if (process.platform === 'win32') {
    const { exiftoolPath } = require('exiftool-vendored');
    try {
      const bin = await exiftoolPath();
      execFileSync(bin, ['-ver'], { timeout: 4000, stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

function createRecordingExifToolMock() {
  const calls = [];
  return {
    calls,
    async write(file, tags, writeArgs) {
      calls.push({ file, tags, writeArgs });
      return { updated: 1, created: 0, unchanged: 0 };
    },
    async read(file) {
      return { SourceFile: file };
    },
    async end() {},
  };
}

function inspectVideoWithFfmpeg(ffmpegPath, videoPath) {
  const res = spawnSync(
    ffmpegPath,
    ['-hide_banner', '-i', videoPath, '-f', 'ffmetadata', '-'],
    { encoding: 'utf8' }
  );
  if (res.status !== 0) {
    throw new Error(`ffmpeg inspect failed: ${res.stderr}`);
  }
  return {
    ffmetadata: res.stdout || '',
    streamSummary: res.stderr || '',
  };
}

test('buildExifTagsForImage and buildExifTagsForVideo construct clean Apple device metadata without third-party signatures', () => {
  const date = new Date(2026, 10, 28, 14, 17, 28);
  const profile = DEVICE_PROFILES.iphone_17_pro_max;

  const imgTags = buildExifTagsForImage(profile, date, true);
  assert.equal(imgTags.Make, 'Apple');
  assert.equal(imgTags.Model, 'iPhone 17 Pro Max');
  assert.equal(imgTags.DateTimeOriginal, '2026:11:28 14:17:28');
  assert.match(imgTags.ImageUniqueID, /^[0-9A-F]{32}$/);
  assert.equal(JSON.stringify(imgTags).includes('MetaGhost'), false);

  const vidTags = buildExifTagsForVideo(profile, date, true);
  assert.equal(vidTags['QuickTime:Make'], 'Apple');
  assert.equal(vidTags['QuickTime:Model'], 'iPhone 17 Pro Max');
  assert.equal(vidTags['Keys:Model'], 'iPhone 17 Pro Max');
  assert.match(vidTags.UserComment, /^[0-9A-F]{32}$/);
  assert.equal(JSON.stringify(vidTags).includes('MetaGhost'), false);
});

test('MediaProcessor strips AI chunks, converts PNG to JPG, re-encodes & cleans videos', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clearmeta-test-'));
  const liveExifTool = await canRunExifToolLive();
  const exiftool = liveExifTool ? createExifTool() : createRecordingExifToolMock();
  const ffmpegPath = resolveFfmpegPath();
  const processor = new MediaProcessor({ ffmpegPath, exiftool, hasVideoToolbox: false });

  t.after(async () => {
    await exiftool.end();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // 1. PNG with AI tEXt chunk -> JPG conversion + EXIF spoofing
  const aiPngPath = path.join(tmpDir, 'ai_render.png');
  createTestPngWithAiChunks(aiPngPath);
  const origPngHash = await computeSha256(aiPngPath);

  const imgResult = await processor.processFile(aiPngPath, {
    deviceProfile: 'iphone_17_pro_max',
    datePreset: 'minus_1_3',
    deepClean: true,
    antiAi: true,
    fakeHash: true,
    pngToJpg: true,
    renameMode: 'img_timestamp',
    outputMode: 'custom',
    customOutputDir: path.join(tmpDir, 'out'),
  });

  assert.ok(imgResult.outputName.endsWith('.jpg'));
  assert.match(imgResult.outputName, /^IMG_\d{8}_\d{6}\.jpg$/);
  assert.notEqual(imgResult.sha256, origPngHash);

  const outBytes = fs.readFileSync(imgResult.outputPath).toString('latin1');
  assert.equal(outBytes.includes('ComfyUI'), false);
  assert.equal(outBytes.includes('DPM++'), false);

  if (liveExifTool) {
    const imgTags = await exiftool.read(imgResult.outputPath);
    assert.equal(imgTags.Make, 'Apple');
    assert.equal(imgTags.Model, 'iPhone 17 Pro Max');
    assert.equal(imgTags.Parameters, undefined);
    assert.ok(imgTags.ImageUniqueID, 'ImageUniqueID should be set');
  } else {
    assert.ok(
      exiftool.calls.some(
        (c) => Array.isArray(c.writeArgs) && c.writeArgs.includes('-all=')
      )
    );
    assert.ok(
      exiftool.calls.some(
        (c) => c.tags && c.tags.Make === 'Apple' && c.tags.Model === 'iPhone 17 Pro Max'
      )
    );
  }

  // 2. Duplicate output filename collision handling
  const imgResult2 = await processor.processFile(aiPngPath, {
    deviceProfile: 'none',
    datePreset: 'custom',
    customDate: '2026-11-20T10:00:00',
    deepClean: true,
    antiAi: true,
    fakeHash: true,
    pngToJpg: true,
    renameMode: 'keep_clean',
    outputMode: 'custom',
    customOutputDir: path.join(tmpDir, 'out'),
  });
  assert.equal(imgResult2.outputName, 'ai_render_clean.jpg');
  const imgResult3 = await processor.processFile(aiPngPath, {
    deviceProfile: 'none',
    datePreset: 'custom',
    customDate: '2026-11-20T10:00:00',
    deepClean: true,
    antiAi: true,
    fakeHash: true,
    pngToJpg: true,
    renameMode: 'keep_clean',
    outputMode: 'custom',
    customOutputDir: path.join(tmpDir, 'out'),
  });
  assert.equal(imgResult3.outputName, 'ai_render_clean_1.jpg');

  // 3. scanMediaPaths skips cleaned/ and non-media files
  const cleanedDir = path.join(tmpDir, 'cleaned');
  fs.mkdirSync(cleanedDir, { recursive: true });
  fs.copyFileSync(imgResult.outputPath, path.join(cleanedDir, 'ignored.jpg'));
  fs.writeFileSync(path.join(tmpDir, 'notes.txt'), 'ignore me');
  const scanned = scanMediaPaths([tmpDir]);
  assert.equal(scanned.some((x) => x.name === 'ai_render.png'), true);
  assert.equal(scanned.some((x) => x.name === 'ignored.jpg'), false);
  assert.equal(scanned.some((x) => x.name === 'notes.txt'), false);

  // 4. Synthetic video with ComfyUI & AIGC metadata
  const synthVideo = path.join(tmpDir, 'synth_comfy.mp4');
  execFileSync(ffmpegPath, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=320x240:d=1',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=44100:cl=stereo',
    '-t',
    '1',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    '-movflags',
    '+use_metadata_tags',
    '-metadata',
    'comment={"prompt":{"1":{"class_type":"ComfyUI"}}}',
    '-metadata',
    'AIGC={"Label":"1","ContentProducer":"test"}',
    synthVideo,
  ]);
  const synthVideoHash = await computeSha256(synthVideo);
  const synthResult = await processor.processFile(synthVideo, {
    deviceProfile: 'iphone_17_pro_max',
    datePreset: 'minus_1_3',
    deepClean: true,
    reencodeVideo: true,
    fakeHash: true,
    antiAi: true,
    renameMode: 'img_timestamp',
    outputMode: 'custom',
    customOutputDir: path.join(tmpDir, 'out_synth'),
  });

  assert.match(synthResult.outputName, /^IMG_\d{8}_\d{6}\.mp4$/);
  assert.notEqual(synthResult.sha256, synthVideoHash);

  const probeSynth = inspectVideoWithFfmpeg(ffmpegPath, synthResult.outputPath);
  assert.equal(/(^|\n)AIGC=/i.test(probeSynth.ffmetadata), false);
  assert.equal(probeSynth.ffmetadata.includes('ComfyUI'), false);
  assert.equal(probeSynth.ffmetadata.includes('MetaGhost'), false);
  assert.equal(probeSynth.streamSummary.includes('MetaGhost'), false);
  assert.match(probeSynth.ffmetadata, /(^|\n)make=Apple(\r?\n|$)/);
  assert.match(probeSynth.ffmetadata, /(^|\n)model=iPhone 17 Pro Max(\r?\n|$)/);
  assert.equal(probeSynth.streamSummary.includes('Core Media Video'), true);
  assert.equal(probeSynth.streamSummary.includes('Core Media Audio'), true);

  if (liveExifTool) {
    const synthTags = await exiftool.read(synthResult.outputPath);
    assert.equal(synthTags.Make, 'Apple');
    assert.equal(synthTags.Model, 'iPhone 17 Pro Max');
  }

  // 5. Real ComfyUI video uploaded in session
  const sampleVideo =
    'C:/Users/Danil/.gemini/antigravity/brain/bb236ada-1ae8-4a44-b7a9-87e27ce18a99/.user_uploaded/media_1796086771532_def3ea14.mp4';
  if (fs.existsSync(sampleVideo)) {
    const origVideoHash = await computeSha256(sampleVideo);
    const vidResult = await processor.processFile(sampleVideo, {
      deviceProfile: 'iphone_17_pro_max',
      datePreset: 'minus_1_3',
      deepClean: true,
      reencodeVideo: true,
      fakeHash: true,
      antiAi: true,
      renameMode: 'img_timestamp',
      outputMode: 'custom',
      customOutputDir: path.join(tmpDir, 'out_video'),
    });

    assert.match(vidResult.outputName, /^IMG_\d{8}_\d{6}\.mp4$/);
    assert.notEqual(vidResult.sha256, origVideoHash);

    const probeReal = inspectVideoWithFfmpeg(ffmpegPath, vidResult.outputPath);
    assert.equal(/(^|\n)AIGC=/i.test(probeReal.ffmetadata), false);
    assert.equal(probeReal.ffmetadata.includes('ComfyUI'), false);
    assert.equal(probeReal.ffmetadata.includes('MetaGhost'), false);
    assert.equal(probeReal.streamSummary.includes('MetaGhost'), false);
    assert.match(probeReal.ffmetadata, /(^|\n)make=Apple(\r?\n|$)/);
    assert.match(probeReal.ffmetadata, /(^|\n)model=iPhone 17 Pro Max(\r?\n|$)/);
    assert.equal(probeReal.streamSummary.includes('Core Media Video'), true);
    assert.equal(probeReal.streamSummary.includes('Core Media Audio'), true);
  }
});
