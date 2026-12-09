import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const script = await readFile(new URL("./build-ios-web.mjs", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const segment = (from, to) => {
  const start = script.indexOf(from);
  const end = script.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `Missing build section ${from}`);
  return script.slice(start, end);
};
const declarations = segment('const apiBaseUrl =', 'const appStoreModeCss =');
const replacements = segment('function replaceAllRequired(', 'function replaceSupportBadgesForIos(');
const transform = segment('function buildIosIndexHtml(', 'function buildIosAppJs(');
const context = { inputHtml: html };
vm.runInNewContext(`${declarations}\n${replacements}\n${transform}\nresult = buildIosIndexHtml(inputHtml);`, context);
const native = context.result;
assert.equal((html.match(/href="web-(?:visual-refresh|style-picker|swipe)\.css/g) || []).length, 3);
assert.equal((html.match(/src="web-(?:visual-refresh|style-picker)\.js/g) || []).length, 2);
assert.doesNotMatch(native, /(?:href|src)="web-(?:visual-refresh|style-picker|swipe)\./);
assert.doesNotMatch(native, /family=(?:Public\+Sans|Sora):/);
assert.match(native, /family=Chakra\+Petch:/);
assert.match(native, /family=Syne:/);
assert.match(native, /src="sonic-ios-runtime\.js\?v=/);
assert.match(native, /src="app\.min\.js\?v=/);
assert.match(native, /src="discovery-experience\.js\?v=/);
assert.match(native, /name="theme-color" content="#06111f"/);
console.log("PASS: actual native index transform excludes all five web assets and web fonts; native runtime retained.");
