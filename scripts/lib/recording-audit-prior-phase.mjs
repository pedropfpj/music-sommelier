// Pure, offline import of an explicitly pinned recording-audit phase. This file
// performs no filesystem, network, browser or media operations. Validators must
// be pure: async/sync (attempt, currentPlanEntry) => true or { passed: true }.
import {createHash} from 'node:crypto';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const hashPattern = /^[a-f0-9]{64}$/;
const statuses = new Set(['played', 'unavailable', 'failed', 'gated', 'pending', 'interrupted']);
const requireValue = (condition, message) => { if (!condition) throw new Error(`Prior-phase import rejected: ${message}`); };
const clone = value => JSON.parse(JSON.stringify(value));
const canonical = value => {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
};
const same = (left, right) => canonical(left) === canonical(right);
const validDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const configKeys = ['engineNames', 'minimumSeconds', 'caseMs', 'readOnlyLookups', 'disabledProviders'];

function validateHashes(value, label) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0, `${label} missing`);
  requireValue(Object.entries(value).every(([key, hash]) => key && typeof hash === 'string' && hashPattern.test(hash)), `${label} contains an invalid hash`);
}

function projectPlan(entry, current = false) {
  requireValue(entry && typeof entry === 'object', 'invalid plan entry');
  const row = current ? entry.row : null;
  if (row) requireValue(digest(JSON.stringify(row)) === entry.rowHash, `current raw row hash differs for ${entry.caseKey}`);
  const value = {
    caseKey: entry.caseKey,
    rowHash: entry.rowHash,
    style: row?.style ?? entry.style,
    recordingIds: entry.recordingIds,
    artist: row?.artist ?? entry.artist,
    title: row?.song ?? entry.title,
    previewUrl: (row ? row.preview_url : entry.previewUrl) ?? null,
    coverArtUrl: (row ? row.cover_art_url : entry.coverArtUrl) ?? null,
    catalogPath: entry.catalogPath
  };
  requireValue(typeof value.caseKey === 'string' && value.caseKey && hashPattern.test(value.rowHash || ''), 'plan case key/row hash missing');
  requireValue(typeof value.style === 'string' && value.style && typeof value.artist === 'string' && value.artist && typeof value.title === 'string' && value.title, `plan identity missing for ${value.caseKey}`);
  requireValue(Array.isArray(value.recordingIds) && value.recordingIds.every(id => typeof id === 'string' && id), `plan recording IDs missing for ${value.caseKey}`);
  requireValue(typeof value.catalogPath === 'string' && value.catalogPath, `plan catalog path missing for ${value.caseKey}`);
  return value;
}

function parseJournal(text) {
  requireValue(typeof text === 'string' && text.length > 0, 'journal text missing');
  const lines = text.split('\n');
  let lastNonempty = lines.length - 1;
  while (lastNonempty >= 0 && !lines[lastNonempty].trim()) lastNonempty--;
  const records = [];
  let incompleteTail = null;
  for (let index = 0; index <= lastNonempty; index++) {
    if (!lines[index].trim()) continue;
    let record;
    try { record = JSON.parse(lines[index]); }
    catch {
      requireValue(index === lastNonempty && !text.endsWith('\n'), `invalid complete journal line ${index + 1}`);
      incompleteTail = {line: index + 1, bytes: Buffer.byteLength(lines[index]), sha256: digest(lines[index]), preservedWithoutRewrite: true};
      break;
    }
    requireValue(record && typeof record === 'object' && !Array.isArray(record) && typeof record.type === 'string', `invalid journal event at line ${index + 1}`);
    records.push({record, line: index + 1});
  }
  requireValue(records.length > 0, 'no complete journal event');
  return {records, incompleteTail, missingFinalNewline: !text.endsWith('\n')};
}

/**
 * @param {object} input
 * @param {Buffer|string|Uint8Array} input.reportBytes Exact previous JSON bytes.
 * @param {string} input.journalText Exact append-only JSONL contents.
 * @param {string} input.expectedHarnessHash Explicit operator/CLI pin; never infer
 * it from the report itself. A new harness is allowed, a changed app/data is not.
 * @param {object} input.current {origin,sha,build,sourceHashes,configuration,plan}
 * @param {Function} input.validatePlayed (attempt,currentEntry) => true/{passed:true}
 * @param {Function} input.validateUnavailable Same contract; reruns metadata preflight.
 */
export async function importPriorPhase({reportBytes, journalText, expectedHarnessHash, current, validatePlayed, validateUnavailable} = {}) {
  requireValue(typeof expectedHarnessHash === 'string' && hashPattern.test(expectedHarnessHash), 'an explicit expected prior harness hash is required');
  requireValue(typeof reportBytes === 'string' || reportBytes instanceof Uint8Array, 'exact report bytes are required');
  requireValue(typeof validatePlayed === 'function' && typeof validateUnavailable === 'function', 'both evidence validators are required');
  let report;
  try { report = JSON.parse(Buffer.from(reportBytes).toString('utf8')); }
  catch { throw new Error('Prior-phase import rejected: invalid report JSON'); }
  requireValue(report?.schemaVersion === 1, 'unsupported report schema');
  requireValue(report.harnessHash === expectedHarnessHash, 'prior harness hash differs from the explicit pin');
  requireValue(hashPattern.test(report.identityHash || ''), 'prior identity hash missing');
  requireValue(typeof report.runId === 'string' && report.runId, 'prior runId missing');
  requireValue(current && typeof current === 'object', 'current contract missing');
  for (const key of ['origin', 'sha', 'build']) requireValue(typeof current[key] === 'string' && current[key] && current[key] === report[key], `${key} differs`);
  validateHashes(report.sourceHashes, 'prior sourceHashes');
  validateHashes(current.sourceHashes, 'current sourceHashes');
  requireValue(same(report.sourceHashes, current.sourceHashes), 'sourceHashes differ');
  requireValue(report.provenance?.verificationStarted === true, 'prior verificationStarted is not true');
  requireValue(same(report.provenance.startSourceHashes, report.sourceHashes), 'prior startSourceHashes do not bind the served bytes');
  requireValue(report.configuration && current.configuration, 'configuration missing');
  for (const key of configKeys) {
    requireValue(Object.hasOwn(report.configuration, key) && Object.hasOwn(current.configuration, key), `configuration.${key} missing`);
    requireValue(same(report.configuration[key], current.configuration[key]), `configuration.${key} differs`);
  }
  const engines = current.configuration.engineNames;
  requireValue(Array.isArray(engines) && engines.length > 0 && engines.every(engine => ['chromium', 'webkit'].includes(engine)) && new Set(engines).size === engines.length, 'invalid engineNames');
  requireValue(Number.isFinite(current.configuration.minimumSeconds) && current.configuration.minimumSeconds >= 1 && Number.isFinite(current.configuration.caseMs) && current.configuration.caseMs > 0, 'invalid playback criteria');
  requireValue(typeof current.configuration.readOnlyLookups === 'boolean' && Array.isArray(current.configuration.disabledProviders), 'invalid provider configuration');
  requireValue(Array.isArray(report.plan) && Array.isArray(current.plan) && report.plan.length > 0 && report.plan.length === current.plan.length, 'plan size differs');
  const priorProjection = report.plan.map(entry => projectPlan(entry));
  const currentProjection = current.plan.map(entry => projectPlan(entry, true));
  requireValue(same(priorProjection, currentProjection), 'raw plan identity/order differs');
  requireValue(new Set(currentProjection.map(entry => entry.caseKey)).size === currentProjection.length, 'duplicate plan case key');
  const entries = new Map(current.plan.map(entry => [entry.caseKey, entry]));
  const projected = new Map(currentProjection.map(entry => [entry.caseKey, entry]));
  const parsed = parseJournal(journalText);
  const runs = new Set();
  for (const {record, line} of parsed.records) {
    if (record.type !== 'run_started') continue;
    requireValue(record.identityHash === report.identityHash, `journal run identity differs at line ${line}`);
    requireValue(typeof record.runId === 'string' && record.runId, `journal runId missing at line ${line}`);
    runs.add(record.runId);
  }
  requireValue(runs.has(report.runId), 'journal has no matching run_started receipt');
  const verifiedRuns = new Set();
  let startReceipt = false;
  for (const {record, line} of parsed.records) {
    if (record.type !== 'asset_verification') continue;
    requireValue(same(record.sourceHashes, report.sourceHashes), `journal asset hashes differ at line ${line}`);
    if (record.phase === 'start') verifiedRuns.add(record.runId);
    if (record.runId === report.runId && record.phase === 'start') startReceipt = true;
  }
  requireValue(startReceipt, 'journal has no source-bound initial asset verification');

  const reference = (attempt, outerRunId, label, allowPartial = false) => {
    const runId = attempt?.runId || outerRunId;
    requireValue(attempt && typeof attempt === 'object' && runs.has(runId), `${label}: unknown runId`);
    requireValue(verifiedRuns.has(runId), `${label}: run has no source-bound asset verification`);
    if (outerRunId) requireValue(runId === outerRunId, `${label}: nested runId differs`);
    requireValue(engines.includes(attempt.engine), `${label}: engine differs`);
    const expected = projected.get(attempt.caseKey);
    requireValue(expected && attempt.rowHash === expected.rowHash, `${label}: case key/row hash differs`);
    requireValue(Number.isSafeInteger(attempt.attemptNumber) && attempt.attemptNumber > 0, `${label}: invalid attempt number`);
    if (!allowPartial) {
      requireValue(statuses.has(attempt.status), `${label}: unknown attempt status`);
      for (const [key, value] of [['style', expected.style], ['artist', expected.artist], ['title', expected.title]]) {
        requireValue(attempt[key] === value || (attempt.status === 'interrupted' && attempt[key] === undefined), `${label}: ${key} differs`);
      }
      if (attempt.recordingIds !== undefined) requireValue(same(attempt.recordingIds, expected.recordingIds), `${label}: recording IDs differ`);
      if (attempt.recordingId) requireValue(attempt.recordingId === expected.recordingIds[0], `${label}: primary recording ID differs`);
      requireValue(validDate(attempt.startedAt), `${label}: startedAt missing`);
    }
    return {runId, expected, entry: entries.get(attempt.caseKey), key: `${runId}|${attempt.engine}|${attempt.caseKey}|${attempt.attemptNumber}`};
  };
  const starts = new Map(), finished = new Map(), finishedOrder = [];
  for (const {record, line} of parsed.records) {
    if (record.type === 'case_started') {
      const value = reference(record, record.runId, `started line ${line}`, true);
      requireValue(validDate(record.at), `started line ${line}: timestamp missing`);
      if (starts.has(value.key)) requireValue(same(starts.get(value.key).record, record), `conflicting duplicate started receipt at line ${line}`);
      else starts.set(value.key, {record, line, ...value});
    }
    if (record.type === 'case_finished') {
      requireValue(record.result, `finished line ${line}: result missing`);
      const value = reference(record.result, record.runId, `finished line ${line}`);
      requireValue(starts.has(value.key), `finished line ${line}: no matching started receipt`);
      if (finished.has(value.key)) requireValue(same(finished.get(value.key).attempt, record.result), `conflicting duplicate finished receipt at line ${line}`);
      else { finished.set(value.key, {...value, line, attempt: record.result}); finishedOrder.push(value.key); }
    }
  }
  requireValue(Array.isArray(report.attempts), 'prior attempts missing');
  for (const attempt of report.attempts) {
    const value = reference(attempt, attempt.runId || report.runId, 'checkpoint attempt');
    requireValue(finished.has(value.key), 'checkpoint attempt is missing from the full journal');
    requireValue(same(finished.get(value.key).attempt, attempt), 'checkpoint and journal attempt disagree');
  }
  const priorReportSHA256 = digest(reportBytes), priorJournalSHA256 = digest(journalText);
  const phaseId = digest(JSON.stringify({priorReportSHA256, priorJournalSHA256, expectedHarnessHash}));
  const phase = {phaseId, priorRunId: report.runId, priorIdentityHash: report.identityHash, priorHarnessHash: expectedHarnessHash, priorReportSHA256, priorJournalSHA256};
  const attempts = [];
  for (const key of finishedOrder) {
    const value = finished.get(key), attempt = clone(value.attempt);
    let evidenceRevalidated = false;
    if (attempt.status === 'played' || attempt.status === 'unavailable') {
      const validation = await (attempt.status === 'played' ? validatePlayed : validateUnavailable)(clone(attempt), clone(value.entry));
      requireValue(validation === true || validation?.passed === true, `${attempt.status} evidence did not revalidate for ${attempt.caseKey}`);
      evidenceRevalidated = true;
    }
    attempt.runId = value.runId;
    attempt.priorPhaseProvenance = {...phase, originalRunId: value.runId, journalLine: value.line, evidenceRevalidated, reuseAllowed: evidenceRevalidated};
    attempts.push(attempt);
  }
  const unfinished = [];
  for (const [key, value] of starts) {
    if (finished.has(key)) continue;
    const expected = value.expected;
    const attempt = {runId: value.runId, engine: value.record.engine, caseKey: expected.caseKey, rowHash: expected.rowHash, style: expected.style,
      artist: expected.artist, title: expected.title, recordingIds: [...expected.recordingIds], recordingId: expected.recordingIds[0] || null,
      attemptNumber: value.record.attemptNumber, phase: value.record.attemptNumber === 1 ? 'first-pass' : 'retry', startedAt: value.record.at,
      status: 'interrupted', reason: 'prior_phase_case_started_without_finished_receipt', recoveredFromJournal: true,
      priorPhaseProvenance: {...phase, originalRunId: value.runId, journalLine: value.line, evidenceRevalidated: false, reuseAllowed: false}};
    attempts.push(attempt); unfinished.push({engine: attempt.engine, caseKey: attempt.caseKey, attemptNumber: attempt.attemptNumber, runId: attempt.runId});
  }
  attempts.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.attemptNumber - b.attemptNumber);
  const first = new Map();
  for (const attempt of attempts) { const key = `${attempt.engine}|${attempt.caseKey}`; if (!first.has(key)) first.set(key, attempt); }
  const firstFailures = [...first.values()].filter(attempt => attempt.status !== 'played').map(attempt => ({runId: attempt.runId, engine: attempt.engine, caseKey: attempt.caseKey, attemptNumber: attempt.attemptNumber, status: attempt.status, reason: attempt.reason || null, startedAt: attempt.startedAt}));
  requireValue(Array.isArray(report.pageErrors) && report.blockedWrites && typeof report.blockedWrites === 'object' && !Array.isArray(report.blockedWrites), 'prior diagnostic containers missing');
  requireValue(Object.values(report.blockedWrites).every(value => Number.isSafeInteger(value) && value >= 0), 'invalid blockedWrites counters');
  requireValue(Array.isArray(report.providerRateLimits), 'prior providerRateLimits missing');
  const providerEvents = parsed.records.filter(({record}) => record.type === 'provider_rate_limit').map(({record}) => record.value);
  const providerRateLimits = [...new Map([...report.providerRateLimits, ...providerEvents].map(value => {
    requireValue(value && typeof value.key === 'string' && value.key && value.status === 429, 'invalid prior provider rate-limit receipt');
    return [canonical(value), clone(value)];
  })).values()];
  return {
    attempts,
    reusableAttempts: attempts.filter(attempt => attempt.priorPhaseProvenance.reuseAllowed),
    provenance: {...phase, sourceMode: report.sourceMode || null, priorVerificationStarted: true, priorVerificationFinished: report.provenance.verificationFinished === true,
      checkpointAttempts: report.attempts.length, journalFinishedAttempts: finished.size, importedAttempts: attempts.length, unfinished, firstFailures,
      incompleteJournalTail: parsed.incompleteTail, missingFinalNewline: parsed.missingFinalNewline,
      priorReportError: report.error || null, priorAssetErrors: clone(report.assetErrors || []),
      priorRunErrors: parsed.records.filter(({record}) => record.type === 'run_error').map(({record}) => clone(record)),
      diagnosticCoverage: 'Page errors and blocked-write totals are checkpoint observations; a stale initial checkpoint cannot establish zero errors for the full interrupted phase.'},
    pageErrors: clone(report.pageErrors),
    blockedWrites: clone(report.blockedWrites),
    providerRateLimits
  };
}
