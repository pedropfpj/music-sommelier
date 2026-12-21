import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import vm from 'node:vm';
import webGenres from '../web-genres.js';
import { EXPECTED_WEB_GROUP_COUNT, EXPECTED_WEB_STYLE_IDS, assertStyleCatalogContract } from './style-catalog-contract.mjs';

const root = new URL('../', import.meta.url);
const source = file => readFile(new URL(file, root), 'utf8');
const [html, app, script] = await Promise.all(['index.html', 'app.js', 'web-style-art.js'].map(source));
assert.equal(EXPECTED_WEB_GROUP_COUNT, 18);
assert.equal(EXPECTED_WEB_STYLE_IDS.length, 216);

// Reconstruct the browser's groups independently of the art manifest. The web
// app moves existing Rock / Wave options (notably darkwave) before adding
// the web-only genre groups. The original groups use the first option as id.
const select = html.match(/<select\b[^>]*\bid=["']style["'][^>]*>([\s\S]*?)<\/select>/i)?.[1];
const rock = app.match(/const\s+WEB_ROCK_WAVE_STYLES\s*=\s*(\{[\s\S]*?\n\});/)?.[1];
assert(select && rock, 'Missing #style or WEB_ROCK_WAVE_STYLES');
const rockIds = Object.keys(vm.runInNewContext('(' + rock + ')', {}));
const expected = new Map([['rock_wave', rockIds]]);
for (const [, body] of select.matchAll(/<optgroup\b[^>]*>([\s\S]*?)<\/optgroup>/gi)) {
  const ids = [...body.matchAll(/<option\b[^>]*\bvalue=["']([^"']+)["']/gi)]
    .map(match => match[1]).filter(id => !rockIds.includes(id));
  assert(ids.length && !expected.has(ids[0]), 'Missing or duplicate style group');
  expected.set(ids[0], ids);
}
for (const group of webGenres.groups) {
  assert(!expected.has(group.id), 'Duplicate group ' + group.id);
  expected.set(group.id, group.styles.map(style => style.id));
}
assert.equal(expected.size, EXPECTED_WEB_GROUP_COUNT);
assertStyleCatalogContract([...expected.values()].flat(), 'Real web picker');

const window = {};
vm.runInNewContext(script, { window }, { filename: 'web-style-art.js' });
assert.equal(typeof window.SonicStyleArt?.attach, 'function');
const groups = window.SonicStyleArt.groups;
assert.deepEqual(Object.keys(groups).sort(), [...expected.keys()].sort(), 'Incorrect artwork group ids');
for (const [group, ids] of expected) {
  assert(Array.isArray(groups[group]), 'Expected style ids for ' + group);
  assert.deepEqual([...groups[group]].sort(), [...ids].sort(), 'Artwork assigned to wrong group: ' + group);
}

// Verify the RIFF size and actual image dimensions, including extended WebP.
function checkImage(bytes, file, maxBytes = 512 * 1024) {
  assert(bytes.length >= 256 && bytes.length <= maxBytes, file + ' unexpected bytes: ' + bytes.length);
  assert.equal(bytes.toString('latin1', 0, 4), 'RIFF', file);
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8, file + ' truncated RIFF');
  assert.equal(bytes.toString('latin1', 8, 12), 'WEBP', file);
  let width, height;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const code = bytes.toString('latin1', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    assert(start + size <= bytes.length, file + ' truncated ' + code);
    if (code === 'VP8 ') {
      assert(size >= 10 && bytes.readUIntLE(start + 3, 3) === 0x2a019d, file + ' invalid VP8 frame');
      width = bytes.readUInt16LE(start + 6) & 0x3fff;
      height = bytes.readUInt16LE(start + 8) & 0x3fff;
      break;
    }
    if (code === 'VP8L') {
      assert(size >= 5 && bytes[start] === 0x2f, file + ' invalid lossless frame');
      const dimensions = bytes.readUInt32LE(start + 1);
      width = (dimensions & 0x3fff) + 1;
      height = ((dimensions >>> 14) & 0x3fff) + 1;
      break;
    }
    offset = start + size + (size & 1);
  }
  assert(width >= 64 && width <= 2048 && height >= 64 && height <= 2048,
    file + ' invalid WebP dimensions: ' + width + 'x' + height);
  return { width, height };
}

const seen = new Map();
const sizes = {};
for (const variant of ['photo', 'ink']) {
  const dir = new URL('web-style-art/v1/' + variant + '/', root);
  const names = (await readdir(dir)).filter(name => /\.webp$/i.test(name)).sort();
  assert.deepEqual(names, EXPECTED_WEB_STYLE_IDS.map(id => id + '.webp').sort(), 'Incorrect file list in ' + variant);
  sizes[variant] = 0;
  for (const name of names) {
    const file = variant + '/' + name;
    const bytes = await readFile(new URL(name, dir));
    checkImage(bytes, file);
    const hash = createHash('sha256').update(bytes).digest('hex');
    assert(!seen.has(hash), file + ' duplicates ' + seen.get(hash));
    seen.set(hash, file);
    sizes[variant] += bytes.length;
  }
}
assert.equal(seen.size, EXPECTED_WEB_STYLE_IDS.length * 2);
// The shipped thumbnail coordinates must describe the exact roster and file.
const manifest = JSON.parse(script.match(/^  const thumbnails = (.+);$/m)?.[1] || 'null');
assert(manifest, 'Missing web style thumbnail manifest');
const ids = manifest.ids.split(' ');
assert.deepEqual(ids, [...expected.values()].flat().sort(), 'Run node scripts/build-web-style-thumbnails.mjs');
assert.match(manifest.url, /^web-style-art\/v1\/ink-thumbnails-[a-f0-9]{12}\.webp$/);
const atlas = await readFile(new URL(manifest.url, root));
assert(manifest.url.endsWith(createHash('sha256').update(atlas).digest('hex').slice(0, 12) + '.webp'));
assert.equal(manifest.stride - manifest.gutter * 2, 44, 'Thumbnail size must match the picker');
const cell = manifest.stride * manifest.scale;
assert.deepEqual(checkImage(atlas, manifest.url, 800 * 1024), {
  width: cell * manifest.columns,
  height: cell * Math.ceil(ids.length / manifest.columns)
});
assert(atlas.length < sizes.ink / 5, 'Keep the gallery significantly smaller than the full illustrations');
sizes.thumbnails = atlas.length;
console.log('PASS web style art', { groups: expected.size, styles: EXPECTED_WEB_STYLE_IDS.length, uniqueImages: seen.size, bytes: sizes });
