import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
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
