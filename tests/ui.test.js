const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { TRANSLATIONS } = require('../src/shared/i18n');

test('all data-i18n keys in index.html exist in both RU and EN translations', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '../src/renderer/index.html'),
    'utf8'
  );
  const matches = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(matches.length > 10, 'Expected data-i18n attributes in index.html');
  for (const key of matches) {
    assert.ok(TRANSLATIONS.ru[key], `Missing RU key: ${key}`);
    assert.ok(TRANSLATIONS.en[key], `Missing EN key: ${key}`);
  }
});

test('RU and EN translation objects have matching top-level keys', () => {
  const ruKeys = Object.keys(TRANSLATIONS.ru).sort();
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  assert.deepEqual(ruKeys, enKeys);
});
