import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// The caller supplies a fresh projection of the authoritative plan, not a task store.
export function progress(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.tasks) || !Array.isArray(snapshot.gates) || !Array.isArray(snapshot.blockers)) throw new Error('tasks, gates and blockers must be arrays');
  const ids = new Set();
  for (const task of snapshot.tasks) {
    if (typeof task.id !== 'string' || !task.id.trim() || ids.has(task.id) || typeof task.name !== 'string' || !task.name.trim() || !['pending', 'in_progress', 'implemented', 'completed'].includes(task.status)) throw new Error('invalid or duplicate task');
    ids.add(task.id);
    if (task.status === 'completed' && (typeof task.evidence !== 'string' || !task.evidence.trim() || !['passed', 'not_required'].includes(task.verification))) throw new Error(`completed task lacks verification evidence: ${task.id}`);
  }
  for (const gate of snapshot.gates) {
    if (typeof gate.name !== 'string' || !gate.name.trim() || !['pending', 'passed', 'failed'].includes(gate.status) || (gate.status === 'passed' && (typeof gate.evidence !== 'string' || !gate.evidence.trim()))) throw new Error('invalid verification gate');
  }
  if (snapshot.blockers.some(b => typeof b !== 'string' || !b.trim())) throw new Error('invalid blocker');
  const completed = snapshot.tasks.filter(t => t.status === 'completed');
  const openGates = snapshot.gates.filter(g => g.status !== 'passed');
  const total = snapshot.tasks.length;
  // Never turn an open gate into a fabricated 99%: omit the percentage instead.
  const percent = total && !(completed.length === total && (!snapshot.gates.length || openGates.length || snapshot.blockers.length)) ? Math.floor(completed.length * 100 / total) : null;
  return { phase: snapshot.phase || 'Unspecified', completed: completed.map(t => t.name), current: snapshot.tasks.filter(t => t.status === 'in_progress' || t.status === 'implemented').map(t => ({ name: t.name, status: t.status })), remaining: snapshot.tasks.filter(t => t.status === 'pending').map(t => t.name), gates: snapshot.gates.map(({ name, status }) => ({ name, status })), blockers: snapshot.blockers, total, done: completed.length, percent };
}

// The existing Markdown fallback is the task list. Evidence stays beside each
// completed checkbox, so recovery does not depend on a separate progress file.
export function markdownSnapshot(markdown) {
  const tasks = [];
  const blockers = [];
  const gates = [];
  let phase = 'Unspecified';
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const phaseLine = /^Phase: (.+)$/.exec(line);
    if (phaseLine && phaseLine[1].trim()) phase = phaseLine[1].trim();
    const gate = /^Verification: (.+?) \| (pending|failed|passed)(?: \| (.+))?$/.exec(line);
    if (gate) gates.push({ name: gate[1], status: gate[2], ...(gate[3] ? { evidence: gate[3] } : {}) });
    else if (line.startsWith('Verification:')) throw new Error('invalid verification line');
    const blocker = /^Blocker: (.+)$/.exec(line);
    if (blocker) blockers.push(blocker[1]);
    const match = /^- \[([ xX~>-])\] (.+?)(?: <!-- evidence: (.+?) -->)?$/.exec(line);
    if (!match) {
      if (/^\s*[-*] \[/.test(line)) throw new Error('unsupported checklist item');
      continue;
    }
    const status = ({ ' ': 'pending', '-': 'in_progress', '>': 'in_progress', '~': 'implemented', x: 'completed', X: 'completed' })[match[1]];
    tasks.push({ id: String(tasks.length + 1), name: match[2], status, ...(status === 'completed' ? { verification: 'passed', evidence: match[3] } : {}) });
  }
  return { phase, tasks, gates, blockers };
}

export function format(report) {
  const list = values => values.length ? values.join(', ') : 'None';
  const heading = report.percent === null ? `PES Progress — ${report.done}/${report.total} tasks verified` : `PES Progress — ${report.percent}% (${report.done}/${report.total} tasks verified)`;
  return [heading, '', `- Phase: ${report.phase}`, `- Completed: ${list(report.completed)}`, `- Current: ${list(report.current.map(t => `${t.name}${t.status === 'implemented' ? ' (implemented; verification pending)' : ''}`))}`, `- Remaining: ${list(report.remaining)}`, `- Verification: ${list(report.gates.map(g => `${g.name} (${g.status})`))}`, `- Blockers: ${list(report.blockers)}`].join('\n');
}

// Cursor records publication only; the plan and evidence stay with their owner.
export function publication(report, previous, now, significant = false) {
  if (!Number.isFinite(now)) throw new Error('invalid time');
  if (previous && (typeof previous.digest !== 'string' || !/^[a-f0-9]{64}$/.test(previous.digest) || !Number.isFinite(previous.at))) throw new Error('invalid publication cursor');
  const message = format(report);
  const digest = createHash('sha256').update(message).digest('hex');
  const changed = !previous || previous.digest !== digest;
  const due = !previous || significant || now - previous.at >= 120000;
  return { emit: changed && due, message, cursor: { digest, at: now } };
}

// Read one ephemeral JSON snapshot from stdin or a named file. Print a message,
// never write plan state or mark it published on the user's behalf.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const input = JSON.parse(readFileSync(process.argv[2] || 0, 'utf8'));
    if (typeof input.planFile === 'string') input.snapshot = markdownSnapshot(readFileSync(input.planFile, 'utf8'));
    else if (typeof input.markdown === 'string') input.snapshot = markdownSnapshot(input.markdown);
    const result = publication(progress(input.snapshot), input.previous ?? null, input.now ?? Date.now(), input.significant ?? false);
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    process.stderr.write(`progress: ${error.message}\n`);
    process.exitCode = 1;
  }
}
