const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEVICE_PROFILES,
  getMediaKind,
  resolveTargetDate,
  formatExifDate,
  formatIsoUtcDate,
  buildOutputFilename,
  generateUniqueHex,
} = require('../src/shared/presets');

test('getMediaKind identifies images, videos, and unsupported files', () => {
  assert.equal(getMediaKind('/Users/test/clip.MP4'), 'video');
  assert.equal(getMediaKind('/Users/test/movie.mov'), 'video');
  assert.equal(getMediaKind('/Users/test/photo.PNG'), 'image');
  assert.equal(getMediaKind('/Users/test/pic.webp'), 'image');
  assert.equal(getMediaKind('/Users/test/song.mp3'), null);
  assert.equal(getMediaKind('/Users/test/doc.pdf'), null);
});

test('resolveTargetDate shifts within requested ranges', () => {
  const anchor = new Date('2026-12-01T12:00:00Z');
  const shifted13 = resolveTargetDate('minus_1_3', '', anchor);
  const diffHours = (anchor.getTime() - shifted13.getTime()) / 3600000;
  assert.ok(diffHours >= 24 && diffHours <= 72, `Expected 24..72h, got ${diffHours}`);

  const custom = resolveTargetDate('custom', '2026-11-15T18:30:00');
  assert.equal(custom.getFullYear(), 2026);
  assert.equal(custom.getMonth(), 10);
  assert.equal(custom.getDate(), 15);
});

test('formatters produce expected EXIF and ISO UTC strings', () => {
  const d = new Date(Date.UTC(2026, 10, 28, 14, 17, 28));
  assert.equal(formatIsoUtcDate(d), '2026-11-28T14:17:28Z');
  const local = new Date(2026, 10, 28, 14, 17, 28);
  assert.equal(formatExifDate(local), '2026:11:28 14:17:28');
});

test('buildOutputFilename formats iPhone timestamp, clean suffix, and random hex', () => {
  const d = new Date(2026, 11, 1, 0, 10, 3);
  assert.equal(
    buildOutputFilename('/tmp/video.mp4', '.mp4', 'img_timestamp', d),
    'IMG_20261201_001003.mp4'
  );
  assert.equal(
    buildOutputFilename('/tmp/photo.png', '.jpg', 'keep_clean', d),
    'photo_clean.jpg'
  );
  const randName = buildOutputFilename('/tmp/photo.png', '.jpg', 'random_hex', d);
  assert.match(randName, /^IMG_[0-9a-f]{12}\.jpg$/);
});

test('DEVICE_PROFILES includes iPhone 17 Pro Max with Apple Core Media handlers', () => {
  const prof = DEVICE_PROFILES.iphone_17_pro_max;
  assert.equal(prof.make, 'Apple');
  assert.equal(prof.model, 'iPhone 17 Pro Max');
  assert.equal(prof.videoHandlerVideo, 'Core Media Video');
  assert.equal(prof.videoHandlerAudio, 'Core Media Audio');
  assert.match(generateUniqueHex(16), /^[0-9A-F]{32}$/);
});
