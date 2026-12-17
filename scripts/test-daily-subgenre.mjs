import { assertStyleCatalogContract } from './style-catalog-contract.mjs';
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const runtime = {};
vm.runInNewContext(await read("web-visual-refresh.js"), runtime);
const { dailySubgenre } = runtime.SonicWebRefresh;
const styles = Object.keys(JSON.parse(await read("data/runtime-catalog-v1/manifest.json")).styles);
assertStyleCatalogContract(styles);
assert.equal(dailySubgenre([]), "");
assert.equal(dailySubgenre(["", "house", "house"]), "house");
for (const zone of ["America/Sao_Paulo", "America/New_York", "Europe/Lisbon", "Pacific/Auckland"]) {
  process.env.TZ = zone;
  const cycle = new Set();
  for (let i = 0; i < styles.length; i++) {
    const pick = dailySubgenre(styles, new Date(2026, 9, 1 + i));
    assert.ok(styles.includes(pick));
    assert.equal(pick, dailySubgenre([...styles].reverse(), new Date(2026, 9, 1 + i, 23, 59, 59)));
    assert.notEqual(pick, dailySubgenre(styles, new Date(2026, 9, 2 + i)));
    assert.equal(pick, dailySubgenre(styles, new Date(2026, 9, 1 + i + styles.length)));
    cycle.add(pick);
  }
  assert.equal(cycle.size, styles.length);
}
console.log("PASS daily rotation", styles.length, "subgenres across four time zones");
