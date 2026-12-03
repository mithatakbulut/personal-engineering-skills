import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { progress, format, publication, markdownSnapshot } from './progress.mjs';

const task = (id, status, extra = {}) => ({ id, name: id, status, ...extra });
const done = id => task(id, 'completed', { verification: 'passed', evidence: 'test passed' });
const snapshot = tasks => ({ phase: 'Implement', tasks, gates: [{ name: 'final checks', status: 'pending' }], blockers: [] });

test('counts only completed and verified tasks; distinguishes implementation', () => {
  const r = progress(snapshot([done('one'), task('two', 'implemented'), task('three', 'pending')]));
  assert.equal(r.percent, 33);
  assert.match(format(r), /two \(implemented; verification pending\)/);
  assert.throws(() => progress(snapshot([task('one', 'completed')])), /verification evidence/);
});
test('unpassed verification and blockers cannot produce 100 percent', () => {
  const s = snapshot([done('one')]);
  assert.equal(progress(s).percent, null);
  s.gates[0] = { name: 'final checks', status: 'failed' };
  assert.match(format(progress(s)), /final checks \(failed\)/);
  s.gates[0] = { name: 'final checks', status: 'passed', evidence: 'exit 0' };
  s.blockers = ['review unavailable'];
  assert.equal(progress(s).percent, null);
  assert.match(format(progress(s)), /review unavailable/);
  s.blockers = [];
  assert.equal(progress(s).percent, 100);
});
test('new work and reopened work reduce the calculated progress', () => {
  const s = snapshot([done('one'), task('two', 'pending')]);
  assert.equal(progress(s).percent, 50);
  s.tasks.push(task('three', 'pending'));
  assert.equal(progress(s).percent, 33);
  s.tasks[0] = task('one', 'in_progress');
  assert.equal(progress(s).percent, 0);
});
test('recover from the existing markdown checklist and fail closed without evidence', () => {
  const text = 'Phase: Verification\n- [x] build <!-- evidence: test exit 0 -->\n- [~] integration\n- [ ] review\nBlocker: access unavailable\n';
  const recovered = progress(markdownSnapshot(text));
  assert.equal(recovered.done, 1);
  assert.equal(recovered.percent, 33);
  assert.match(format(recovered), /access unavailable/);
  assert.throws(() => progress(markdownSnapshot('- [x] unsupported claim')), /verification evidence/);
});
test('suppresses duplicate and frequent updates but emits significant changes', () => {
  const a = progress(snapshot([task('one', 'pending')]));
  const first = publication(a, null, 1000);
  assert.equal(first.emit, true);
  assert.equal(publication(a, first.cursor, 500000, true).emit, false);
  const b = progress(snapshot([task('one', 'in_progress')]));
  assert.equal(publication(b, first.cursor, 2000).emit, false);
  assert.equal(publication(b, first.cursor, 121000).emit, true);
  assert.equal(publication(b, first.cursor, 2000, true).emit, true);
});
test('standalone JSON interface supplies a text fallback', () => {
  const output = execFileSync(process.execPath, [new URL('./progress.mjs', import.meta.url).pathname], { input: JSON.stringify({ snapshot: snapshot([task('one', 'pending')]), now: 10 }), encoding: 'utf8' });
  assert.match(JSON.parse(output).message, /^PES Progress — 0%/);
});

test('missing final gates and malformed checklist entries fail closed', () => {
  assert.equal(progress({ ...snapshot([done('one')]), gates: [] }).percent, null);
  assert.throws(() => markdownSnapshot('- [ ] first\n  - [ ] nested'), /unsupported checklist/);
  assert.throws(() => markdownSnapshot('Verification: final | unknown'), /invalid verification/);
  assert.throws(() => progress(snapshot([task('one', 'completed', { verification: 'passed', evidence: ' ' })])), /verification evidence/);
});


test('standalone fallback recovers the checklist from disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pes-progress-'));
  try {
    const file = join(dir, 'plan.md');
    writeFileSync(file, 'Phase: Review\n- [x] build <!-- evidence: exit 0 -->\n- [ ] review\nVerification: final | pending\n');
    const output = execFileSync(process.execPath, [new URL('./progress.mjs', import.meta.url).pathname], { input: JSON.stringify({ planFile: file, now: 10 }), encoding: 'utf8' });
    assert.match(JSON.parse(output).message, /50% \(1\/2 tasks verified\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('publishes the human message as a Markdown status block', () => {
  const report = progress({
    phase: 'Implementation',
    tasks: [done('Trace live-progress helper'), done('Reformat format() output'), task('Update README', 'in_progress'), task('Independent review', 'pending')],
    gates: [{ name: 'final verification', status: 'pending' }],
    blockers: [],
  });
  const expected = [
    'PES Progress — 50% (2/4 tasks verified)',
    '',
    '- Phase: Implementation',
    '- Completed: Trace live-progress helper, Reformat format() output',
    '- Current: Update README',
    '- Remaining: Independent review',
    '- Verification: final verification (pending)',
    '- Blockers: None',
  ];
  assert.deepEqual(format(report).split('\n'), expected);
});

test('accepts ordinary checklist whitespace and rejects an invalid cursor', () => {
  const recovered = progress(markdownSnapshot('Phase:   \n- [X] Build <!-- evidence: exit 0 -->   \nVerification: final | passed | exit 0'));
  assert.equal(recovered.percent, 100);
  assert.equal(recovered.phase, 'Unspecified');
  assert.throws(() => publication(recovered, { digest: 'other', at: 'not-a-number' }, 1000), /invalid publication cursor/);
});
