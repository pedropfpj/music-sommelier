#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSource = fs.readFileSync(path.join(rootDir, "app.js"), "utf8");

function extractFunction(name) {
  const marker = `function ${name}`;
  const start = appSource.indexOf(marker);
  if (start < 0) throw new Error(`Missing function: ${name}`);
  const signatureEnd = appSource.indexOf(") {", start);
  if (signatureEnd < 0) throw new Error(`Missing function body: ${name}`);
  const bodyStart = signatureEnd + 2;
  let depth = 0;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let index = bodyStart; index < appSource.length; index += 1) {
    const character = appSource[index];
    const next = appSource[index + 1];
    if (lineComment) {
      if (character === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (character === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = "";
      continue;
    }
    if (character === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }
    if (character === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }
    if (character === '"' || character === "'" || character === "`") {
      quote = character;
      continue;
    }
    if (character === "{") depth += 1;
    if (character === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Unclosed function: ${name}`);
}

const context = vm.createContext({
  Set,
  currentLanguage: "en",
  safeExternalUrl: (value = "") => String(value || "").trim(),
  normalizeNewsUrl: (value = "") => String(value || "").split("?")[0].replace(/\/$/, "").toLowerCase(),
  sonicArticleMedia: (article = {}) => Array.isArray(article.media) ? article.media : []
});
context.sonicNewsCopy = key => key;

vm.runInContext(`
  ${extractFunction("sonicLocalizedText")}
  ${extractFunction("mergeSonicLocalizedEntries")}
  ${extractFunction("localizeSonicArticle")}
  ${extractFunction("sonicArticleDateValue")}
  ${extractFunction("sonicArticleEventDates")}
  ${extractFunction("localDateTimeInputValue")}
  ${extractFunction("sonicArticleVisualCandidates")}
  ${extractFunction("pickSonicArticleVisual")}
  ${extractFunction("sonicEditorialCardText")}
`, context);

for (const separator of ["·", "-"]) {
  const original = Object.freeze({ title: `Sonic Search Recomenda ${separator} 2026-11-12`, category: "Sonic Search Recomenda" });
  assert.equal(context.sonicEditorialCardText(original, true).title, "Sonic Search Recomenda");
  assert.equal(context.sonicEditorialCardText(original, true).category, "curation");
  assert.equal(context.sonicEditorialCardText(original, false).title, original.title, "Native presentation retains the original title");
  assert.equal(context.sonicEditorialCardText(original, false).category, original.category);
  assert.equal(original.title, `Sonic Search Recomenda ${separator} 2026-11-12`, "Display formatting never mutates the article");
}
for (const title of ["Sonic Search Recomenda", "Sonic Search Recomenda 2026-11-12", "Sonic Search Recomenda · 2026-11-12: lançamentos", "Outra série · 2026-11-12", "Sonic Search Recomenda · 2026-1-2"]) {
  assert.equal(context.sonicEditorialCardText({ title, category: "Radar" }, true).title, title, "Other headlines remain verbatim");
  assert.equal(context.sonicEditorialCardText({ title, category: "Radar" }, true).category, "Radar");
}

const localizedArticle = context.localizeSonicArticle({
  title: "Título em português",
  body: "Corpo em português",
  city: "Guarulhos",
  lineup: [{ name: "Gaida", time: "15h", role: "fechamento" }],
  serviceInfo: {
    address: "Rua Ema Meo Steola, 27",
    price: "Consulte o lote",
    media: [{ url: "https://images.example/poster.jpg", caption: "Legenda em português" }],
    relatedLinks: [{ url: "https://example.com", label: "Fonte oficial" }]
  },
  translations: {
    en: {
      title: "English title",
      body: "English body",
      lineup: [{ role: "closing set" }],
      serviceInfo: {
        price: "Check the current tier",
        media: [{ caption: "English caption" }],
        relatedLinks: [{ label: "Official source" }]
      }
    }
  }
}, "en");

assert.equal(localizedArticle.title, "English title");
assert.equal(localizedArticle.body, "English body");
assert.equal(localizedArticle.city, "Guarulhos");
assert.equal(localizedArticle.lineup[0].name, "Gaida");
assert.equal(localizedArticle.lineup[0].role, "closing set");
assert.equal(localizedArticle.serviceInfo.address, "Rua Ema Meo Steola, 27");
assert.equal(localizedArticle.serviceInfo.price, "Check the current tier");
assert.equal(localizedArticle.serviceInfo.media[0].url, "https://images.example/poster.jpg");
assert.equal(localizedArticle.serviceInfo.media[0].caption, "English caption");
assert.equal(localizedArticle.serviceInfo.relatedLinks[0].url, "https://example.com");
assert.equal(localizedArticle.serviceInfo.relatedLinks[0].label, "Official source");

for (const invalidStart of [null, undefined, "", " ", 0, false, "12", "2026-11-12", "2026-02-30T18:00:00Z"]) {
  assert.equal(context.sonicArticleEventDates({
    eventStartsAt: invalidStart,
    eventEndsAt: "2026-11-12T22:00:00Z"
  }).startsAt, null, String(invalidStart));
}
assert.equal(context.localDateTimeInputValue(null), "");

const startsAt = "2026-11-12T18:00:00.123456-03:00";
for (const invalidEnd of [null, "invalid", "2026-11-12T17:00:00-03:00"]) {
  const dates = context.sonicArticleEventDates({ eventStartsAt: startsAt, eventEndsAt: invalidEnd });
  assert.equal(dates.startsAt.toISOString(), "2026-11-12T21:00:00.123Z");
  assert.equal(dates.endsAt, null);
}

const usedImageKeys = new Set();
const sharedCover = "https://images.example/cosmic.jpg?v=1";
const first = context.pickSonicArticleVisual({ coverImageUrl: sharedCover }, usedImageKeys);
const second = context.pickSonicArticleVisual({
  coverImageUrl: "https://images.example/cosmic.jpg?v=2",
  media: [{ url: "https://images.example/cosmic-detail.jpg", alt: "Detalhe da pista" }]
}, usedImageKeys);
const third = context.pickSonicArticleVisual({ coverImageUrl: sharedCover }, usedImageKeys);

assert.equal(first.url, sharedCover);
assert.equal(second.url, "https://images.example/cosmic-detail.jpg");
assert.equal(second.alt, "Detalhe da pista");
assert.equal(third.url, "");
assert.equal(third.deduplicated, true);
assert.match(appSource, /createSonicEditorialCard\(article, 0, \{ usedImageKeys \}\)/);
assert.match(appSource, /createSonicEditorialArchiveCard\(archiveArticle, articleIndex, \{ usedImageKeys \}\)/);
assert.match(appSource, /rerenderSonicEditorialLanguage\(\);/);
assert.match(appSource, /async function loadMoreSonicEditorialArticles\(\)/);
assert.match(appSource, /new URLSearchParams\(\{ limit: "20", offset: String\(offset\) \}\)/);

console.log("Newsroom policy passed: localized stories follow the selected language, archive visuals stay unique, and older editions are paginated.");
