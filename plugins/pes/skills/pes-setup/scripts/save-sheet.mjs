#!/usr/bin/env node
// Save only a validated candidate based on the sheet the editor actually read.
import { readFileSync, writeFileSync, renameSync, mkdirSync, rmSync, realpathSync, lstatSync, unlinkSync } from 'node:fs';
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
let locked = false;
let temp;
try {
  mkdirSync(lock); locked = true;
  let current;
  try { current = readFileSync(sheet); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (baselinePath === '-' ? current !== undefined : !current || !current.equals(readFileSync(baselinePath))) throw new Error('sheet changed since it was read; reload and retry');
  const backup = `${sheet}.previous`;
  const candidate = readFileSync(operation === 'save' ? candidatePath : backup);
  const { roles, tiers, retired } = JSON.parse(readFileSync(new URL('../../../models.json', import.meta.url), 'utf8'));
  const problems = checkSheet(parseSheet(candidate.toString('utf8')), { roles, defaults: tiers, retired, catalog: JSON.parse(readFileSync(catalogPath, 'utf8')) });
  if (problems.length) throw new Error(problems.join('\n'));
  const atomicWrite = (path, bytes) => {
    temp = join(dirname(path), `.pes-sheet-${randomUUID()}`);
    writeFileSync(temp, bytes, { mode: 0o600, flag: 'wx' });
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
