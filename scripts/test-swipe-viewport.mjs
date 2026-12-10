#!/usr/bin/env node
// Regression for keeping the web swipe stage in place during feedback.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const hash = value => createHash('sha256').update(value).digest('hex');
const args = process.argv.slice(2);
const allowed = new Set(['--prove-candidate', '--app-source', '--report', '--help']);
const options = { appSource: fileURLToPath(new URL('../app.js', import.meta.url)), proveCandidate: false, report: null };
for (let index = 0; index < args.length; index += 1) {
  const flag = args[index];
  assert.ok(allowed.has(flag), `Unknown option ${flag}`);
  if (flag === '--help') {
    console.log('Offline viewport regression: node SCRIPT [--app-source PATH] [--report NEW.json] [--prove-candidate]\nDefault: test the actual app.js function. --prove-candidate requires the unchanged baseline to FAIL, then tests the one-line web-only guard in memory. Does not modify app.js.');
    process.exit(0);
  }
  if (flag === '--prove-candidate') { options.proveCandidate = true; continue; }
  assert.ok(args[index + 1] && !args[index + 1].startsWith('--'), `Missing ${flag} value`);
  const value = path.resolve(args[++index]);
  if (flag === '--app-source') options.appSource = value;
  if (flag === '--report') options.report = value;
}

const marker = 'function scrollResultPanelIntoView({ force = false } = {}) {';
const guard = '  if (!force && swipeFeedbackBusy && isWebVisualRefreshEnabled()) return;';
function extractFunction(source) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0 && source.indexOf(marker, start + marker.length) < 0, 'Expected exactly one result-panel scroll function');
  const end = source.indexOf('\n}', start + marker.length);
  assert.ok(end > start, 'Missing top-level function ending');
  const fn = source.slice(start, end + 2);
  new vm.Script(`(${fn})`);
  return fn;
}

// Behavioral cases: simulated panels expose geometry and record native scroll
// requests. They do not emulate Safari layout/toolbar, compositor or animation.
const cases = [
  { name: 'web-like-busy-parent-above-card-visible', web: true, busy: true, top: -90, calls: 0 },
  { name: 'web-pass-busy-parent-too-low', web: true, busy: true, top: 650, calls: 0 },
  { name: 'web-busy-compact-viewport', web: true, busy: true, top: 510, innerHeight: 600, calls: 0 },
  { name: 'web-busy-reduced-motion-preserves-position', web: true, busy: true, top: -90, reduced: true, calls: 0 },
  { name: 'web-busy-explicit-force', web: true, busy: true, top: -90, force: true, calls: 1, behavior: 'smooth' },
  { name: 'web-busy-force-comfortable', web: true, busy: true, top: 100, force: true, calls: 1, behavior: 'smooth' },
  { name: 'web-first-listen-outside-feedback', web: true, busy: false, top: -90, calls: 1, behavior: 'smooth' },
  { name: 'web-manual-selection-outside-feedback', web: true, busy: false, top: 650, calls: 1, behavior: 'smooth' },
  { name: 'web-comfortable-outside-feedback', web: true, busy: false, top: 100, calls: 0 },
  { name: 'web-reduced-motion-outside-feedback', web: true, busy: false, top: -90, reduced: true, calls: 1, behavior: 'auto' },
  { name: 'packaged-native-busy-behavior-preserved', web: false, busy: true, top: -90, calls: 1, behavior: 'smooth' },
  { name: 'packaged-native-comfortable-preserved', web: false, busy: true, top: 100, calls: 0 },
  { name: 'packaged-native-reduced-motion-preserved', web: false, busy: true, top: -90, reduced: true, calls: 1, behavior: 'auto' },
  { name: 'result-panel-fallback-outside-feedback', web: true, busy: false, top: -90, fallback: true, calls: 1, behavior: 'smooth' },
  { name: 'result-panel-fallback-during-web-feedback', web: true, busy: true, top: -90, fallback: true, calls: 0 },
  { name: 'missing-panel', web: true, busy: false, top: -90, absent: true, calls: 0 },
  { name: 'client-height-fallback-outside-feedback', web: true, busy: false, top: 650, innerHeight: 0, calls: 1, behavior: 'smooth' },
];

function runCase(fn, spec) {
  const calls = [];
  let geometryReads = 0;
  const panel = {
    getBoundingClientRect() { geometryReads += 1; return { top: spec.top }; },
    scrollIntoView(value) { calls.push({ ...value }); },
  };
  const context = vm.createContext({
    swipeFeedbackBusy: spec.busy,
    isWebVisualRefreshEnabled: () => spec.web,
    swipeStartPanel: spec.absent || spec.fallback ? null : panel,
    resultPanel: spec.absent ? null : panel,
    window: { innerHeight: spec.innerHeight ?? 844, matchMedia: () => ({ matches: Boolean(spec.reduced) }) },
    document: { documentElement: { clientHeight: 844 } },
  });
  vm.runInContext(fn, context);
  vm.runInContext(`scrollResultPanelIntoView(${JSON.stringify({ force: Boolean(spec.force) })})`, context, { timeout: 1000 });
  assert.equal(calls.length, spec.calls, `${spec.name}: preserve viewport while feedback is active on web; retain other recenter requests`);
  for (const call of calls) assert.deepEqual(call, { behavior: spec.behavior, block: 'start' }, spec.name);
  return { name: spec.name, passed: true, scrollCalls: calls, geometryReads };
}

function runSuite(fn) {
  const results = cases.map(spec => {
    try { return runCase(fn, spec); }
    catch (error) { return { name: spec.name, passed: false, error: error.message }; }
  });
  return { passed: results.every(item => item.passed), total: results.length,
    passedCount: results.filter(item => item.passed).length, results };
}

const bytesBefore = await fs.readFile(options.appSource);
const baselineFunction = extractFunction(bytesBefore.toString('utf8'));
const baseline = runSuite(baselineFunction);
const report = {
  schemaVersion: 1, finishedAt: new Date().toISOString(),
  scope: 'offline extracted-function VM only; no browser, media, network, product mutation or physical-device performance claim',
  appSource: options.appSource, appSourceHash: hash(bytesBefore), functionSourceHash: hash(baselineFunction),
  mode: options.proveCandidate ? 'baseline-failure-and-private-in-memory-candidate' : 'actual-app-source',
  baseline,
};
if (options.proveCandidate) {
  assert.ok(!baselineFunction.includes(guard.trim()), 'Baseline already has candidate guard; refusing to label it unpatched');
  const candidateFunction = baselineFunction.replace(marker, `${marker}\n${guard}`);
  report.candidateFunctionSourceHash = hash(candidateFunction);
  report.candidateGuard = guard.trim();
  report.candidate = runSuite(candidateFunction);
  report.expectedBaselineFailures = baseline.results.filter(item => !item.passed).map(item => item.name);
  report.passed = !baseline.passed && report.candidate.passed;
} else report.passed = baseline.passed;
assert.equal(hash(await fs.readFile(options.appSource)), report.appSourceHash, 'Source changed during offline test');
if (options.report) {
  await fs.mkdir(path.dirname(options.report), { recursive: true });
  await fs.writeFile(options.report, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({
  passed: report.passed,
  checks: baseline.total,
  sourceHash: report.appSourceHash,
  mode: report.mode,
  baselineFailures: baseline.results.filter(item => !item.passed).map(item => item.name),
  report: options.report
}));
assert.ok(report.passed, options.proveCandidate
  ? 'Expected original source failure plus all in-memory candidate cases passing'
  : 'Viewport regression failed on actual source');
