// Run from the project root after changing the ink art or style IDs.
// Keep atlas coordinates independent of the order of groups in the picker.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import sharp from "sharp";

const script = "web-style-art.js";
const source = await readFile(script, "utf8");
const window = {};
runInNewContext(source, { window }, { filename: script });
const ids = Object.values(window.SonicStyleArt.groups).flat().sort();
assert(ids.length && ids.every(id => /^[a-z0-9_]+$/.test(id)));
assert.equal(new Set(ids).size, ids.length, "Duplicated style ID");

const columns = 18;
const rows = Math.ceil(ids.length / columns);
const icon = 44, gutter = 2, scale = 2;
const stride = (icon + 2 * gutter) * scale;
const width = columns * stride, height = rows * stride;
const pixels = Buffer.alloc(width * height * 3);
// Small batches bound peak memory. Repeating edge pixels keeps WebP blocks
// and fractional display scaling from blending adjacent sleeves.
for (let start = 0; start < ids.length; start += 8) {
  await Promise.all(ids.slice(start, start + 8).map(async (id, offset) => {
    const index = start + offset;
    const pad = gutter * scale;
    const rgb = await sharp(`web-style-art/v1/ink/${id}.webp`)
      .resize(icon * scale, icon * scale, { fit: "cover" })
      .extend({ top: pad, bottom: pad, left: pad, right: pad, extendWith: "copy" })
      .removeAlpha().toColourspace("srgb").raw().toBuffer();
    assert.equal(rgb.length, stride * stride * 3);
    const x = index % columns * stride, y = Math.floor(index / columns) * stride;
    for (let row = 0; row < stride; row++) {
      rgb.copy(pixels, ((y + row) * width + x) * 3, row * stride * 3, (row + 1) * stride * 3);
    }
  }));
}
const bytes = await sharp(pixels, { raw: { width, height, channels: 3 } })
  .webp({ quality: 72, effort: 6 }).toBuffer();
const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
const url = `web-style-art/v1/ink-thumbnails-${hash}.webp`;
const manifest = { url, columns, stride: stride / scale, gutter, scale, ids: ids.join(" ") };
const declaration = /^  const thumbnails = .*;$/m;
assert(declaration.test(source), "Missing thumbnail manifest in web-style-art.js");
const updated = source.replace(declaration, `  const thumbnails = ${JSON.stringify(manifest)};`);
await writeFile(url, bytes);
if (updated !== source) await writeFile(script, updated);
console.log({ url, count: ids.length, width, height, bytes: bytes.length });
