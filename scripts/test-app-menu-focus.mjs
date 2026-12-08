import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { startTestPreviewServer } from './test-preview-server.mjs';

const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
const [engine = 'chromium'] = process.argv.slice(2);
assert.ok(['chromium', 'webkit'].includes(engine));
const app = await fs.readFile(new URL('../app.min.js', import.meta.url));
const html = await fs.readFile(new URL('../index.html', import.meta.url), 'utf8');
const output = new URL(`../.vercel/quality-20261208/visual-ui/menu-focus/${engine}/`, import.meta.url);
await fs.mkdir(output, { recursive: true });
const preview = await startTestPreviewServer();
const browser = await playwright[engine].launch();
const errors = [];
const failures = [];
const checks = [];

async function openPage({ width = 393, fixture = '', query = '' } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 852 }, locale: 'pt-BR', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push({ fixture: fixture || 'web', message: error.message, stack: error.stack }));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== preview.baseUrl) return route.abort();
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
    if (url.pathname === '/app.min.js') return route.fulfill({ body: app, contentType: 'text/javascript' });
    if (fixture && (url.pathname === '/' || url.pathname === '/index.html')) {
      // Deliberately retain the web marker, so every explicit native guard is exercised.
      const attribute = fixture === 'native-dataset' ? 'data-sonic-native-app="true"'
        : fixture === 'ios-class' ? 'class="sonic-ios-app"'
          : fixture === 'store-class' ? 'class="app-store-mode"' : '';
      return route.fulfill({ contentType: 'text/html', body: html.replace('<html ', `<html data-web-audience="true" ${attribute} `) });
    }
    return route.continue();
  });
  await page.addInitScript(() => localStorage.setItem('sonic_search:privacy:analytics:v1', 'no'));
  await page.goto(`${preview.baseUrl}/?qa=1&lang=pt&recommendation=0${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof setActiveAppTab === 'function');
  for (const selector of ['#privacyEssentialBtn', '#languageScreen [data-lang="pt"]', '#authGuestBtn', '#usageGuideContinueBtn', '#tasteCalibrationSkipBtn']) {
    if (await page.locator(selector).isVisible()) await page.locator(selector).click();
  }
  return { page, context };
}

async function assertMenuFocus(page, label) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const focused = await page.evaluate(() => ({ id: document.activeElement?.id || document.activeElement?.tagName, menuOpen: document.body.classList.contains('app-nav-open') }));
  assert.equal(focused.id, 'appMenuBtn', `${label}: ${JSON.stringify(focused)}`);
  const state = await page.locator('#appMenuBtn').evaluate(button => {
    const rect = button.getBoundingClientRect();
    return { expanded: button.getAttribute('aria-expanded'), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: innerWidth, height: innerHeight };
  });
  assert.equal(state.expanded, 'false', label);
  assert.ok(state.left >= 0 && state.right <= state.width + 1 && state.top < state.height && state.bottom > 0, `${label}: restored focus must be in the viewport`);
}

try {
  const { page, context } = await openPage();
  try {
    for (const width of [320, 393]) {
      await page.setViewportSize({ width, height: 852 });
      for (const tab of ['discover', 'library', 'djs', 'news', 'profile']) {
        await page.locator('#appMenuBtn').click();
        const destination = page.locator(`#appTabBar [data-app-tab-target="${tab}"]`);
        await destination.focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => currentActiveAppTabName()), tab);
        await assertMenuFocus(page, `${width}px ${tab} keyboard selection`);
      }
      await page.locator('#appMenuBtn').click();
      await page.locator('#appTabBar [data-app-tab-target="library"]').click();
      await assertMenuFocus(page, `${width}px pointer selection`);
      await page.locator('#appMenuBtn').click();
      await page.locator('#appTabBar [data-app-tab-target="library"]').focus();
      await page.keyboard.press('Escape');
      await assertMenuFocus(page, `${width}px Escape`);
      checks.push({ width, selection: 'five destinations by keyboard and Library by pointer', escape: true });
    }
    // Phone drawers cover the full viewport. At 760px the external backdrop is
    // a real pointer target, without relying on the drawer's rounded corner.
    await page.setViewportSize({ width: 760, height: 852 });
    await page.locator('#appMenuBtn').click();
    await page.locator('#appTabBar [data-app-tab-target="library"]').focus();
    const point = await page.evaluate(() => {
      const right = document.getElementById('appTabBar').getBoundingClientRect().right;
      const x = (right + innerWidth) / 2, y = Math.floor(innerHeight / 2);
      return { x, y, target: document.elementFromPoint(x, y)?.id };
    });
    assert.equal(point.target, 'appMenuBackdrop', 'The backdrop must be actionable outside the drawer');
    await page.mouse.click(point.x, point.y);
    await assertMenuFocus(page, '760px backdrop');
    checks.push({ width: 760, backdrop: 'real pointer click outside drawer' });
    await page.setViewportSize({ width: 1440, height: 960 });
    for (const tab of ['discover', 'library', 'djs', 'news', 'profile']) {
      const destination = page.locator(`#appTabBar [data-app-tab-target="${tab}"]`);
      await destination.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => currentActiveAppTabName()), tab);
      assert.equal(await destination.evaluate(button => document.activeElement === button), true, 'Desktop navigation keeps its visible destination focused');
    }
    checks.push({ width: 1440, desktopFocusPreserved: true });
    await page.setViewportSize({ width: 393, height: 852 });
    await page.locator('#appMenuBtn').focus();
    await page.screenshot({ path: new URL('restored-menu-focus.png', output).pathname });
  } catch (error) { failures.push({ scope: 'menu-focus', message: error.message }); }
  finally { await context.close(); }

  for (const fixture of ['ios-query', 'native-dataset', 'ios-class', 'store-class']) {
    const { page, context } = await openPage({ fixture, query: fixture === 'ios-query' ? '&iosApp=1' : '' });
    try {
      const state = await page.evaluate(() => {
        const html = document.documentElement;
        const matched = [];
        function visit(rules) {
          for (const rule of rules) {
            if (rule.conditionText && rule.constructor.name === 'CSSMediaRule' && !matchMedia(rule.conditionText).matches) continue;
            if (rule.selectorText?.includes(':not(.sonic-ios-app)') && rule.selectorText.includes(':not(.app-store-mode)') && rule.selectorText.includes('data-sonic-native-app')) {
              if (document.querySelector(rule.selectorText)) matched.push(rule.selectorText);
            }
            if (rule.cssRules) visit(rule.cssRules);
          }
        }
        for (const sheet of document.styleSheets) {
          if (sheet.href && new URL(sheet.href).pathname === '/discovery-experience.css') visit(sheet.cssRules);
        }
        return { webMarker: html.dataset.webAudience, shelf: !!document.getElementById('discoverExplore'), roomColor: getComputedStyle(html).getPropertyValue('--room-paper').trim(), matched,
          parents: ['discoverGenreBrowser', 'discoverRockShortcuts', 'discoverStyleShortcuts'].map(id => document.getElementById(id).parentElement.id),
          ios: html.classList.contains('sonic-ios-app'), store: html.classList.contains('app-store-mode'), native: html.dataset.sonicNativeApp };
      });
      assert.equal(state.webMarker, 'true', 'Conflicting web marker must not defeat native isolation');
      assert.equal(state.shelf, false, `${fixture}: native controls cannot be moved into the web shelf`);
      assert.equal(state.roomColor, '', `${fixture}: web room design tokens must not apply`);
      assert.deepEqual(state.matched, [], `${fixture}: new room rules must not match`);
      assert.deepEqual(state.parents, ['swipeStartPanel', 'swipeStartPanel', 'swipeStartPanel']);
      checks.push({ fixture, ...state });
    } catch (error) { failures.push({ scope: fixture, message: error.message }); }
    finally { await context.close(); }
  }
  const report = { engine, passed: failures.length === 0 && errors.length === 0, appSha256: createHash('sha256').update(app).digest('hex'), checks, failures, errors };
  await fs.writeFile(new URL('results.json', output), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  assert.deepEqual(failures, []);
  assert.deepEqual(errors, []);
} finally { await browser.close(); await preview.stop(); }
