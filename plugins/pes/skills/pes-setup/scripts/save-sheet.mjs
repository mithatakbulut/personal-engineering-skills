#!/usr/bin/env node
// Save only a validated candidate based on the sheet the editor actually read.
import { readFileSync, writeFileSync, renameSync, mkdirSync, rmSync, realpathSync, lstatSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { checkSheet, parseSheet } from './t3-sheet.mjs';

const [operation, sheetArg, baselinePath, catalogPath, candidatePath] = process.argv.slice(2);
if (!['save', 'revert'].includes(operation) || !sheetArg || !baselinePath || !catalogPath || (operation === 'save' && !candidatePath)) {
  console.error('usage: save-sheet.mjs save <sheet> <baseline> <catalog> <candidate> | revert <sheet> <baseline> <catalog>');
  process.exit(2);
}
let sheet = resolve(sheetArg);
try { if (lstatSync(sheet).isSymbolicLink()) sheet = realpathSync(sheet); } catch (e) { if (e.code !== 'ENOENT') throw e; }
mkdirSync(dirname(sheet), { recursive: true });
const lock = `${sheet}.lock`;
const recovery = `${lock}.recovery`;
const LOCK_STALE_MS = 10 * 60 * 1000;
const lockToken = randomUUID();
let locked = false;
let temp;

// The lock is a directory holding its owner, so a second save can tell a live
// owner from a crash. Recovery is claimed through a separate file, so two
// recoveries cannot move a lock that the other one has just acquired.
const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};
const owner = () => {
  try { return JSON.parse(readFileSync(`${lock}/owner.json`, 'utf8')); } catch { return undefined; }
};
const stale = () => {
  const info = owner();
  if (info) {
    const at = Date.parse(info.at ?? '');
    return !Number.isFinite(at) || Date.now() - at > LOCK_STALE_MS || !alive(info.pid);
  }
  // A lock can exist without owner metadata between mkdir and the owner write.
  // Only its age shows that the writer died.
  try { return Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS; } catch { return false; }
};
function takeRecovery() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(recovery, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { flag: 'wx', mode: 0o600 });
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let info;
      try { info = JSON.parse(readFileSync(recovery, 'utf8')); } catch { info = undefined; }
      const at = Date.parse(info?.at ?? '');
      const old = info && Number.isFinite(at)
        ? Date.now() - at > LOCK_STALE_MS || !alive(info.pid)
        : (() => { try { return Date.now() - statSync(recovery).mtimeMs > LOCK_STALE_MS; } catch { return false; } })();
      if (!old) return false;
      try { unlinkSync(recovery); } catch {}
    }
  }
  return false;
}
function takeLock() {
  try {
    mkdirSync(lock);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    if (!stale()) throw new Error(`another save is running (pid ${owner()?.pid ?? 'unknown'}); rerun when it finishes`);
    if (!takeRecovery()) throw new Error(`another save is recovering ${lock}; rerun`);
    let aside;
    try {
      if (!stale()) throw new Error(`another save is running (pid ${owner()?.pid ?? 'unknown'}); rerun when it finishes`);
      aside = `${lock}.stale-${process.pid}-${Date.now()}`;
      try { renameSync(lock, aside); } catch (moveError) {
        if (moveError.code !== 'ENOENT') throw new Error(`could not recover the stale lock ${lock}: ${moveError.message}`);
        aside = undefined;
      }
      try { mkdirSync(lock); } catch (race) {
        if (aside) rmSync(aside, { recursive: true, force: true });
        throw new Error(`another save recovered ${lock} first; rerun`);
      }
      if (aside) rmSync(aside, { recursive: true, force: true });
    } finally {
      rmSync(recovery, { force: true });
    }
  }
  try {
    writeFileSync(`${lock}/owner.json`, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), token: lockToken }), { mode: 0o600 });
  } catch (e) {
    rmSync(lock, { recursive: true, force: true });
    throw e;
  }
}
try {
  takeLock(); locked = true;
  let current;
  try { current = readFileSync(sheet); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (baselinePath === '-' ? current !== undefined : !current || !current.equals(readFileSync(baselinePath))) throw new Error('sheet changed since it was read; reload and retry');
  const backup = `${sheet}.previous`;
  const candidate = readFileSync(operation === 'save' ? candidatePath : backup);
  const { roles, tiers, retired } = JSON.parse(readFileSync(new URL('../../../models.json', import.meta.url), 'utf8'));
  const problems = checkSheet(parseSheet(candidate.toString('utf8')), { roles, defaults: tiers, retired, catalog: JSON.parse(readFileSync(catalogPath, 'utf8')) });
  if (problems.length) throw new Error(problems.join('\n'));
  const mode = (() => { try { return statSync(sheet).mode & 0o777; } catch { return 0o600; } })();
  const atomicWrite = (path, bytes) => {
    temp = join(dirname(path), `.pes-sheet-${randomUUID()}`);
    writeFileSync(temp, bytes, { mode, flag: 'wx' });
    renameSync(temp, path); temp = undefined;
  };
  if (current?.equals(candidate)) { console.log('No change.'); }
  else {
    if (current) atomicWrite(backup, current);
    else { try { unlinkSync(backup); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
    atomicWrite(sheet, candidate);
    console.log(operation === 'save' ? 'Saved validated sheet.' : 'Reverted validated sheet.');
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  if (temp) { try { unlinkSync(temp); } catch {} }
  if (locked && owner()?.token === lockToken) rmSync(lock, { recursive: true, force: true });
}
