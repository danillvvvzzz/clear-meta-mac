const path = require('path');
const crypto = require('crypto');

const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.heic',
  '.heif',
  '.tif',
  '.tiff',
]);

const VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.m4v',
  '.mkv',
  '.avi',
  '.webm',
]);

const DEVICE_PROFILES = {
  none: {
    id: 'none',
    label: { ru: 'Только очистка (без профиля)', en: 'Clean only (no device profile)' },
    make: null,
    model: null,
    software: null,
    lensMake: null,
    lensModel: null,
    videoLensModel: null,
    videoHandlerVideo: 'VideoHandler',
    videoHandlerAudio: 'SoundHandler',
  },
  iphone_17_pro_max: {
    id: 'iphone_17_pro_max',
    label: { ru: 'iPhone 17 Pro Max', en: 'iPhone 17 Pro Max' },
    make: 'Apple',
    model: 'iPhone 17 Pro Max',
    software: '26.1',
    lensMake: 'Apple',
    lensModel: 'iPhone 17 Pro Max back triple camera 6.765mm f/1.78',
    videoLensModel: 'iPhone 17 Pro Max',
    videoHandlerVideo: 'Core Media Video',
    videoHandlerAudio: 'Core Media Audio',
    focalLength: 6.765,
    focalLengthIn35mm: 24,
    fNumber: 1.78,
  },
  iphone_16_pro_max: {
    id: 'iphone_16_pro_max',
    label: { ru: 'iPhone 16 Pro Max', en: 'iPhone 16 Pro Max' },
    make: 'Apple',
    model: 'iPhone 16 Pro Max',
    software: '18.6.2',
    lensMake: 'Apple',
    lensModel: 'iPhone 16 Pro Max back triple camera 6.765mm f/1.78',
    videoLensModel: 'iPhone 16 Pro Max',
    videoHandlerVideo: 'Core Media Video',
    videoHandlerAudio: 'Core Media Audio',
    focalLength: 6.765,
    focalLengthIn35mm: 24,
    fNumber: 1.78,
  },
  iphone_15_pro: {
    id: 'iphone_15_pro',
    label: { ru: 'iPhone 15 Pro', en: 'iPhone 15 Pro' },
    make: 'Apple',
    model: 'iPhone 15 Pro',
    software: '18.5',
    lensMake: 'Apple',
    lensModel: 'iPhone 15 Pro back triple camera 6.765mm f/1.78',
    videoLensModel: 'iPhone 15 Pro',
    videoHandlerVideo: 'Core Media Video',
    videoHandlerAudio: 'Core Media Audio',
    focalLength: 6.765,
    focalLengthIn35mm: 24,
    fNumber: 1.78,
  },
  samsung_s25_ultra: {
    id: 'samsung_s25_ultra',
    label: { ru: 'Samsung Galaxy S25 Ultra', en: 'Samsung Galaxy S25 Ultra' },
    make: 'samsung',
    model: 'SM-S938B',
    software: 'S938BXXU1AYB4',
    lensMake: 'samsung',
    lensModel: 'Galaxy S25 Ultra Wide Camera',
    videoLensModel: 'SM-S938B',
    videoHandlerVideo: 'VideoHandle',
    videoHandlerAudio: 'SoundHandle',
    focalLength: 6.3,
    focalLengthIn35mm: 23,
    fNumber: 1.7,
  },
  pixel_10_pro: {
    id: 'pixel_10_pro',
    label: { ru: 'Google Pixel 10 Pro', en: 'Google Pixel 10 Pro' },
    make: 'Google',
    model: 'Pixel 10 Pro',
    software: 'HDR+ 1.0',
    lensMake: 'Google',
    lensModel: 'Pixel 10 Pro back camera 6.9mm f/1.68',
    videoLensModel: 'Pixel 10 Pro',
    videoHandlerVideo: 'VideoHandle',
    videoHandlerAudio: 'SoundHandle',
    focalLength: 6.9,
    focalLengthIn35mm: 24,
    fNumber: 1.68,
  },
  sony_a7iv: {
    id: 'sony_a7iv',
    label: { ru: 'Sony A7 IV (ILCE-7M4)', en: 'Sony A7 IV (ILCE-7M4)' },
    make: 'SONY',
    model: 'ILCE-7M4',
    software: 'ILCE-7M4 v4.00',
    lensMake: 'SONY',
    lensModel: 'FE 35mm F1.4 GM',
    videoLensModel: 'FE 35mm F1.4 GM',
    videoHandlerVideo: 'Video Media Handler',
    videoHandlerAudio: 'Sound Media Handler',
    focalLength: 35.0,
    focalLengthIn35mm: 35,
    fNumber: 1.4,
  },
};

const DATE_PRESETS = {
  minus_1_3: { id: 'minus_1_3', minHours: 24, maxHours: 72 },
  minus_3_7: { id: 'minus_3_7', minHours: 72, maxHours: 168 },
  minus_7_30: { id: 'minus_7_30', minHours: 168, maxHours: 720 },
  now: { id: 'now', minHours: 0, maxHours: 0 },
  custom: { id: 'custom', minHours: 0, maxHours: 0 },
};

const DEFAULT_OPTIONS = {
  deviceProfile: 'iphone_17_pro_max',
  datePreset: 'minus_1_3',
  customDate: '',
  deepClean: true,
  reencodeVideo: true,
  fakeHash: true,
  antiAi: true,
  pngToJpg: true,
  renameMode: 'img_timestamp', // 'img_timestamp' | 'keep_clean' | 'random_hex'
  videoEncoder: 'auto', // 'auto' | 'videotoolbox' | 'libx264'
  jpgQuality: 95,
  syncFileTimestamps: true,
  outputMode: 'subfolder', // 'subfolder' | 'custom'
  customOutputDir: '',
};

function getMediaKind(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (VIDEO_EXTENSIONS.has(ext)) return 'video';
  return null;
}

function resolveTargetDate(datePreset, customDateStr, now = new Date()) {
  if (datePreset === 'custom' && customDateStr) {
    const parsed = new Date(customDateStr);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  const preset = DATE_PRESETS[datePreset] || DATE_PRESETS.minus_1_3;
  if (preset.maxHours === 0) {
    return new Date(now.getTime());
  }
  const minMs = preset.minHours * 3600 * 1000;
  const maxMs = preset.maxHours * 3600 * 1000;
  const deltaMs = minMs + crypto.randomInt(0, maxMs - minMs + 1);
  return new Date(now.getTime() - deltaMs);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatExifDate(date) {
  return (
    `${date.getFullYear()}:${pad2(date.getMonth() + 1)}:${pad2(date.getDate())} ` +
    `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
  );
}

function formatIsoUtcDate(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function formatIsoLocalDate(date) {
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T` +
    `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`
  );
}

function buildOutputFilename(inputPath, targetExt, renameMode, targetDate) {
  const baseName = path.basename(inputPath, path.extname(inputPath));
  const cleanExt = targetExt.startsWith('.') ? targetExt : `.${targetExt}`;

  if (renameMode === 'keep_clean') {
    return `${baseName}_clean${cleanExt}`;
  }
  if (renameMode === 'random_hex') {
    const rand = crypto.randomBytes(6).toString('hex');
    return `IMG_${rand}${cleanExt}`;
  }
  const d = targetDate || new Date();
  const stamp =
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_` +
    `${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
  return `IMG_${stamp}${cleanExt}`;
}

function generateUniqueHex(bytes = 16) {
  return crypto.randomBytes(bytes).toString('hex').toUpperCase();
}

module.exports = {
  IMAGE_EXTENSIONS,
  VIDEO_EXTENSIONS,
  DEVICE_PROFILES,
  DATE_PRESETS,
  DEFAULT_OPTIONS,
  getMediaKind,
  resolveTargetDate,
  formatExifDate,
  formatIsoUtcDate,
  formatIsoLocalDate,
  buildOutputFilename,
  generateUniqueHex,
};
