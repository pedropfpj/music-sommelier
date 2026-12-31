#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [indexSource, appSource, stylesSource] = await Promise.all([
  readFile(path.join(rootDir, "index.html"), "utf8"),
  readFile(path.join(rootDir, "app.js"), "utf8"),
  readFile(path.join(rootDir, "styles.css"), "utf8")
]);

const primaryTargets = Array.from(indexSource.matchAll(/data-app-tab-target="([^"]+)"[^>]*data-primary-app-tab/g), (match) => match[1]);
const safeTabSource = appSource.match(/function safeAppTabName\([\s\S]*?\n}/)?.[0];
assert.ok(safeTabSource, "Route validation must be available");
const makeSafeTab = native => new Function("hasAdminAccess", "isNativeAppRuntime", "isAppStoreRuntimeMode", `${safeTabSource}; return safeAppTabName;`)(() => false, () => native, () => false);
const safeTab = makeSafeTab(false);
assert.equal(safeTab("rock"), "discover", "Old Rock links must lead to electronic discovery");
assert.equal(safeTab("recommends"), "recommends", "Weekly discovery must remain available");
assert.equal(safeTab("profile"), "profile", "Saved tracks must remain available");
assert.equal(safeTab("library"), "library", "The web library needs its own destination");
assert.equal(safeTab("tv"), "tv", "TV must be directly reachable on web");
assert.equal(makeSafeTab(true)("tv"), "discover", "Native keeps TV links on Discover");
assert.equal(makeSafeTab(true)("library"), "profile", "Native keeps the existing Profile library");
assert.equal(safeTab("admin"), "discover", "Unauthorized admin links must remain blocked");
assert.equal(safeTab("friends"), "friends");
assert.equal(makeSafeTab(true)("friends"), "profile", "This release must remain web-only");
assert.deepEqual(primaryTargets, ["discover", "library", "djs", "tv", "news", "profile"], "Web navigation has six primary destinations");
assert.doesNotMatch(indexSource, /data-app-tab-target="filters"/, "Filters must not return to primary navigation");
assert.match(indexSource, /id="discoverFiltersBtn"/, "Discover needs a contextual filters shortcut");
assert.match(indexSource, /id="morePanel"[\s\S]*?data-more-tab-target="about"[\s\S]*?data-more-tab-target="support"[\s\S]*?data-more-tab-target="legal"/, "More must group institutional routes");
assert.match(appSource, /if \(safeTab === "filters"\) return "discover";/, "Filters must keep Discover selected");
const primarySource = appSource.match(/function primaryAppTabName\([\s\S]*?\n}/)?.[0];
const webPrimary = new Function("safeAppTabName", "isNativeAppRuntime", "isAppStoreRuntimeMode", `${primarySource}; return primaryAppTabName;`)(safeTab, () => false, () => false);
for (const tab of ["more", "about", "support", "legal"]) assert.equal(webPrimary(tab), "profile", "Secondary options remain under Profile on web");
assert.equal(webPrimary("friends"), "profile", "Friends remains reachable within Profile");
assert.equal(webPrimary("library"), "library", "Library must keep its own destination selected");
assert.equal(webPrimary("tv"), "tv", "TV must keep its own destination selected");
assert.match(indexSource, /id="profileMoreBtn"/, "Existing More routes must stay reachable");
assert.match(appSource, /bind\(discoverFiltersBtn,[\s\S]*?setActiveAppTab\("filters"/, "Filters shortcut must navigate");
assert.match(appSource, /bind\(morePanel,[\s\S]*?data-more-tab-target[\s\S]*?setActiveAppTab\(nextTab/, "More cards must navigate");
assert.match(appSource, /const navElement = refreshedWebNav \? appTabBar\?\.closest\?\.\("\.hero"\) : compactNav \? appMenuBtn : appTabBar;/, "Panel focus must measure the web header or the existing compact menu and tab bar");
assert.match(stylesSource, /\.discover-filters-btn[\s\S]*?min-height:\s*44px/, "Filters shortcut needs an accessible touch target");
assert.match(stylesSource, /@media \(max-width: 760px\)[\s\S]*?\.more-route-grid[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\)/, "More cards must stack on phones");

console.log("Simplified navigation contract passed: six primary destinations with contextual Filters and More routes.");
