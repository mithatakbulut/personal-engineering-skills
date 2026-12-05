# PES documentation

Start with the repository [README](../README.md). These documents describe the current release. Agent instructions live in the plugin under [`plugins/pes/`](../plugins/pes/README.md); they are not user documentation.

## Use PES

| Document | Purpose |
|---|---|
| [getting-started.md](getting-started.md) | Prerequisites, installation, first run, model setup, update and uninstall |
| [workflows.md](workflows.md) | How `pes-mode` routes work, playbooks, review, verification, PR delivery, progress, and approval boundaries |
| [skills.md](skills.md) | Catalog of bundled skills and playbooks, grouped by the problem they solve |
| [configuration.md](configuration.md) | The model sheet, role routing, adaptive routing, and provider portability |
| [capability-matrix.md](capability-matrix.md) | What is installed, activated, invocable, delegated, and verified on each host |
| [troubleshooting.md](troubleshooting.md) | Install, model, hook, PR, and backup failures, with recovery steps |
| [../config/policy.md](../config/policy.md) | Serial, no-fallback, no-merge policy overlay |

## Understand and maintain

| Document | Purpose |
|---|---|
| [architecture.md](architecture.md) | Repository layout, distribution model, install lifecycle, and trust boundaries |
| [ci.md](ci.md) | Change-aware CI suites, the merge gate, and local verification |
| [maintainers/upstream-sync.md](maintainers/upstream-sync.md) | Pinned upstream sources, generated versus preserved files, and deterministic regeneration |
| [maintainers/releasing.md](maintainers/releasing.md) | Versioning, tagging, release checklist, and owner-only repository settings |
| [evaluation.md](evaluation.md) | Field-evaluation log and benchmark design for measuring whether PES helps |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | Contributor workflow and evidence expectations |
| [../SECURITY.md](../SECURITY.md) | Vulnerability reporting and the instruction-versus-enforcement boundary |
| [../CHANGELOG.md](../CHANGELOG.md) | Release notes |
