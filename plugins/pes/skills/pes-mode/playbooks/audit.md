### Audit

**Measure first, quantify every finding, convert to issues. An audit ends at a report the user can act on, not at code changes, unless the brief asks for fixes.**

1. Frame the scope and the baseline: what is measured (files, runs, logs, time window), from which primary source (`git log`, CI runs, DB queries, file counts), and what "good" would look like. State the baseline numbers before any finding.
2. Sweep the scope with targeted searches and record counts, not impressions. Every finding cites its evidence: file:line, command + output, or a link. An estimate where a query exists is a failed finding (see **principle-explain-the-number**).
3. Report findings as a table: severity, count/percent where countable, evidence pointer, and the smallest fix shape. Distinguish measured facts from inferences; label guesses as guesses.
4. Convert when asked (or when the brief implies follow-through): one GitHub issue per finding with acceptance criteria, linked to the report. Duplicate-check against existing issues first.
5. Close with the generalization note: which sibling areas share the pattern and were not audited, so the next audit starts there instead of rediscovering it.

**Reply:** baseline, findings table, issues created (or explicitly not), limitations, and what was not covered.
