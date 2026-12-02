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
const LOCK_STALE_MS = 10 * 60 * 1000;
let locked = false;
let temp;

// The lock is a directory holding its owner, so a second save can tell a live
// owner from a crash. A stale lock is moved aside rather than deleted in place:
// two recoveries race on the rename, and only one wins.
const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};
function takeLock() {
  try {
    mkdirSync(lock);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let info;
    try { info = JSON.parse(readFileSync(`${lock}/owner.json`, 'utf8')); } catch { info = undefined; }
    const at = Date.parse(info?.at ?? '');
    const stale = !Number.isFinite(at) || Date.now() - at > LOCK_STALE_MS || !alive(info?.pid);
    if (!stale) throw new Error(`another save is running (pid ${info?.pid ?? 'unknown'}); rerun when it finishes`);
    const aside = `${lock}.stale-${process.pid}-${Date.now()}`;
    try { renameSync(lock, aside); } catch (moveError) { throw new Error(`could not recover the stale lock ${lock}: ${moveError.message}`); }
    try { mkdirSync(lock); } catch (race) { rmSync(aside, { recursive: true, force: true }); throw new Error(`another save recovered ${lock} first; rerun`); }
    rmSync(aside, { recursive: true, force: true });
  }
  writeFileSync(`${lock}/owner.json`, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { mode: 0o600 });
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
  if (locked) rmSync(lock, { recursive: true, force: true });
}
