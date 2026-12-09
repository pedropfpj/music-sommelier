// Shared, persistent research throttle. This module never calls a provider or
// changes production settings. Every cooperating research process uses one
// dispatch clock; a provider rejection pauses subsequent work persistently.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const directory = fileURLToPath(new URL('../.vercel/genre-depth-audit-20261209/provider-research/', import.meta.url));
const intervals = Object.freeze({ itunes: 4100, apple_music: 800, bandcamp: 1500 });

async function read(file) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}
async function locked(provider, callback) {
  if (!Object.hasOwn(intervals, provider)) throw new Error('Unconfigured research provider');
  await fs.mkdir(directory, { recursive: true });
  const lock = path.join(directory, provider + '.lock');
  const stateFile = path.join(directory, provider + '.json');
  const deadline = Date.now() + 60000;
  for (;;) {
    try { await fs.mkdir(lock); break; }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const owner = await read(path.join(lock, 'owner.json'));
      if (owner.pid) {
        let alive = true;
        try { process.kill(owner.pid, 0); } catch (probe) { if (probe.code === 'ESRCH') alive = false; else throw probe; }
        if (!alive) { await fs.rm(lock, { recursive: true, force: true }); continue; }
      }
      if (Date.now() > deadline) throw new Error('Research throttle lock busy; inspect the owner, do not reset provider state');
      await delay(100);
    }
  }
  try {
    await fs.writeFile(path.join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, acquiredAt: Date.now() }), { mode: 0o600 });
    const state = await read(stateFile);
    return await callback(state, async next => {
      const temporary = stateFile + '.' + process.pid + '.tmp';
      await fs.writeFile(temporary, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
      await fs.rename(temporary, stateFile);
    });
  } finally { await fs.rm(lock, { recursive: true, force: true }); }
}

export async function reserveProviderResearchSlot(provider = 'itunes') {
  return locked(provider, async (state, save) => {
    if (state.paused) throw new Error(`${provider} research is paused after a provider rejection: ${state.reason}; do not reset to evade limits`);
    await delay(Math.max(0, (state.lastDispatchAt || 0) + intervals[provider] - Date.now()));
    const issuedAt = Date.now();
    await save({ ...state, paused: false, lastDispatchAt: issuedAt, dispatches: (state.dispatches || 0) + 1, minimumIntervalMs: intervals[provider] });
    return issuedAt;
  });
}

export async function pauseProviderResearch(provider, reason, details = {}) {
  return locked(provider, async (state, save) => {
    await save({ ...state, paused: true, pausedAt: new Date().toISOString(), reason: String(reason).slice(0, 500), details });
  });
}
