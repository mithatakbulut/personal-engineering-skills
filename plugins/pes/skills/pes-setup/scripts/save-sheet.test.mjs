import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./save-sheet.mjs', import.meta.url));
const models = JSON.parse(readFileSync(new URL('../../../models.json', import.meta.url)));
const catalog = { providers: ['gpt', 'gemini'].map(id => ({ providerInstanceId: id, canRunChildTask: true, models: [{ id: `${id}-test`, options: [] }] })) };
const initial = '# keep this comment\n' + models.roles.map(({role, tier}) => `${role}: ${Array.isArray(models.tiers[tier]) ? 'gpt/gpt-test, gemini/gemini-test' : 'gpt/gpt-test'}`).join('\n') + '\nsession hook: on\n';

test('validated saves preserve content, reject stale or invalid edits, and revert', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pes-sheet-test-'));
  try {
    const sheet = join(dir, 'models.md'), baseline = join(dir, 'baseline'), candidate = join(dir, 'candidate'), cat = join(dir, 'catalog');
    for (const [path, value] of [[sheet, initial], [baseline, initial], [cat, JSON.stringify(catalog)]]) writeFileSync(path, value);
    const changed = initial.replace('bug-fix: gpt/gpt-test', 'bug-fix: gemini/gemini-test');
    writeFileSync(candidate, changed);
    const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    assert.equal(run('save', sheet, baseline, cat, candidate).status, 0);
    assert.equal(readFileSync(sheet, 'utf8'), changed);
    assert.equal(readFileSync(`${sheet}.previous`, 'utf8'), initial);
    assert.notEqual(run('save', sheet, baseline, cat, candidate).status, 0);
    writeFileSync(baseline, changed);
    writeFileSync(candidate, changed.replace('bug-fix: gemini/gemini-test', 'bug-fix: missing/model'));
    assert.notEqual(run('save', sheet, baseline, cat, candidate).status, 0);
    assert.equal(readFileSync(sheet, 'utf8'), changed);
    assert.equal(run('revert', sheet, baseline, cat).status, 0);
    assert.equal(readFileSync(sheet, 'utf8'), initial);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a stale lock is recovered, and a live owner is never displaced', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pes-sheet-lock-'));
  try {
    const sheet = join(dir, 'models.md'), baseline = join(dir, 'baseline'), candidate = join(dir, 'candidate'), cat = join(dir, 'catalog');
    for (const [path, value] of [[sheet, initial], [baseline, initial], [cat, JSON.stringify(catalog)]]) writeFileSync(path, value);
    writeFileSync(candidate, initial.replace('bug-fix: gpt/gpt-test', 'bug-fix: gemini/gemini-test'));
    const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

    mkdirSync(`${sheet}.lock`);
    writeFileSync(`${sheet}.lock/owner.json`, JSON.stringify({ pid: 999999999, at: new Date(0).toISOString() }));
    assert.equal(run('save', sheet, baseline, cat, candidate).status, 0);
    assert.equal(existsSync(`${sheet}.lock`), false);

    mkdirSync(`${sheet}.lock`);
    writeFileSync(`${sheet}.lock/owner.json`, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
    assert.notEqual(run('save', sheet, baseline, cat, candidate).status, 0);
    assert.equal(lstatSync(`${sheet}.lock`).isDirectory(), true);
    assert.equal(readFileSync(sheet, 'utf8'), initial.replace('bug-fix: gpt/gpt-test', 'bug-fix: gemini/gemini-test'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a fresh lock without owner metadata is not stale, but an old one is recoverable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pes-sheet-ownerless-'));
  try {
    const sheet = join(dir, 'models.md'), baseline = join(dir, 'baseline'), candidate = join(dir, 'candidate'), cat = join(dir, 'catalog');
    for (const [path, value] of [[sheet, initial], [baseline, initial], [cat, JSON.stringify(catalog)]]) writeFileSync(path, value);
    const changed = initial.replace('bug-fix: gpt/gpt-test', 'bug-fix: gemini/gemini-test');
    writeFileSync(candidate, changed);
    const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

    mkdirSync(`${sheet}.lock`);
    assert.notEqual(run('save', sheet, baseline, cat, candidate).status, 0);
    assert.equal(lstatSync(`${sheet}.lock`).isDirectory(), true);
    assert.equal(readFileSync(sheet, 'utf8'), initial);

    utimesSync(`${sheet}.lock`, new Date(0), new Date(0));
    assert.equal(run('save', sheet, baseline, cat, candidate).status, 0);
    assert.equal(readFileSync(sheet, 'utf8'), changed);
    assert.equal(existsSync(`${sheet}.lock`), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('concurrent saves elect one writer and leave no lock behind', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pes-sheet-concurrent-'));
  try {
    const sheet = join(dir, 'models.md'), baseline = join(dir, 'baseline'), candidate = join(dir, 'candidate'), cat = join(dir, 'catalog');
    for (const [path, value] of [[sheet, initial], [baseline, initial], [cat, JSON.stringify(catalog)]]) writeFileSync(path, value);
    const changed = initial.replace('bug-fix: gpt/gpt-test', 'bug-fix: gemini/gemini-test');
    writeFileSync(candidate, changed);
    const run = (...args) => new Promise((resolve) => {
      spawn(process.execPath, [script, ...args], { stdio: 'ignore' }).on('close', resolve);
    });
    mkdirSync(`${sheet}.lock`);
    writeFileSync(`${sheet}.lock/owner.json`, JSON.stringify({ pid: 999999999, at: new Date(0).toISOString() }));

    const statuses = await Promise.all(Array.from({ length: 6 }, () => run('save', sheet, baseline, cat, candidate)));
    assert.equal(statuses.filter((status) => status === 0).length, 1, `statuses: ${statuses.join(',')}`);
    assert.equal(readFileSync(sheet, 'utf8'), changed);
    assert.equal(readFileSync(`${sheet}.previous`, 'utf8'), initial);
    assert.deepEqual(readdirSync(dir).filter((name) => name.includes('.lock')), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('duplicate roles, unknown targets, and malformed options never reach the sheet', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pes-sheet-invalid-'));
  try {
    const sheet = join(dir, 'models.md'), baseline = join(dir, 'baseline'), candidate = join(dir, 'candidate'), cat = join(dir, 'catalog');
    for (const [path, value] of [[sheet, initial], [baseline, initial], [cat, JSON.stringify(catalog)]]) writeFileSync(path, value);
    const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    for (const bad of [
      initial + 'bug-fix: gpt/gpt-test\n',
      initial.replace('bug-fix: gpt/gpt-test', 'bug-fix: gpt/missing-model'),
      initial.replace('bug-fix: gpt/gpt-test', 'bug-fix: gpt/gpt-test effort=high'),
    ]) {
      writeFileSync(candidate, bad);
      assert.notEqual(run('save', sheet, baseline, cat, candidate).status, 0);
      assert.equal(readFileSync(sheet, 'utf8'), initial);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an opt-in escalation target is optional, single, explicit, and validated', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pes-sheet-escalation-'));
  try {
    const sheet = join(dir, 'models.md'), baseline = join(dir, 'baseline'), candidate = join(dir, 'candidate'), cat = join(dir, 'catalog');
    for (const [path, value] of [[sheet, initial], [baseline, initial], [cat, JSON.stringify(catalog)]]) writeFileSync(path, value);
    const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    const optIn = initial + '# adaptive routing: on\nescalation target: gemini/gemini-test\n';
    writeFileSync(candidate, optIn);
    assert.equal(run('save', sheet, baseline, cat, candidate).status, 0);
    assert.equal(readFileSync(sheet, 'utf8'), optIn);
    writeFileSync(baseline, optIn);
    for (const bad of [
      optIn.replace('escalation target: gemini/gemini-test', 'escalation target: inherit-parent'),
      optIn.replace('escalation target: gemini/gemini-test', 'escalation target: gpt/gpt-test, gemini/gemini-test'),
      optIn.replace('escalation target: gemini/gemini-test', 'escalation target: gpt/missing-model'),
      optIn + 'escalation target: gpt/gpt-test\n',
    ]) {
      writeFileSync(candidate, bad);
      assert.notEqual(run('save', sheet, baseline, cat, candidate).status, 0, bad);
      assert.equal(readFileSync(sheet, 'utf8'), optIn);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
