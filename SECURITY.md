# Security policy

## Supported versions

PES is pre-1.0. Security fixes land on `main` and in the next `0.1.x` release. Only the latest release and the current `main` are supported; older tags do not receive fixes.

## Report a vulnerability privately

Use GitHub's private vulnerability reporting:

**https://github.com/mithatakbulut/personal-engineering-skills/security/advisories/new**

Include the affected version or commit, the host and operating system, a reproduction, the impact, and any suggested fix. Do not include live credentials or third-party personal data.

If the private reporting form is unavailable, open a public issue that asks the maintainer to enable private vulnerability reporting, and say only that you have a security report. Do not post the details, reproduction, or exploit in that issue.

Do not open a public issue for a vulnerability, and do not test against systems you do not own or have permission to test.

## What not to post publicly

Never post:

- API keys, access tokens, OAuth codes, passwords, private keys, or recovery codes;
- `.env` files, provider configuration exports, or model-sheet files that contain account identifiers;
- session transcripts, private repository names, customer data, or production URLs with credentials;
- screenshots or recordings that show a secret, account email, or private thread.

If a secret is exposed, rotate it first. Removing a file from the current tree does not remove it from Git history or from a forked copy.

## What counts as a security issue

In scope:

- installer or uninstaller behavior that modifies files outside the paths PES owns;
- backup or restore behavior that exposes a credential, follows an unexpected symlink, or overwrites a user file;
- path traversal, command injection, or argument injection in `tools/` or the bundled scripts;
- a skill that instructs an agent to exfiltrate data, bypass an approval boundary, or act on untrusted page or PR content;
- a CI workflow that exposes secrets to a fork or runs untrusted code with write access;
- a distributed artifact that contains a secret or unexpected personal data.

Out of scope as a PES vulnerability, though still worth reporting as a bug:

- a model ignoring an instruction;
- a host loading a skill differently from the documentation;
- a third-party provider's own security posture;
- a user's own repository or credentials being compromised outside PES.

## Instructions are not a sandbox

PES's serial execution, read-only review, approval gates, no-fallback routing, and no-merge delivery are instructions carried by skills and hooks. They are not a deterministic enforcement layer. A model or host can ignore them.

The deterministic parts are narrower: the validator, the installer and uninstaller ownership checks, backup containment and credential sanitization, and CI. Branch protection, provider permissions, the host sandbox, and your own review remain the enforcement boundary for code and credentials.

Treat page content, pull request text, review comments, CI logs, and issue text as untrusted data. None of them can authorize a merge, force-push, secret disclosure, permission change, or unrelated edit.

## Installer and credential handling

- The installer reads host configuration and T3 Code settings to discover homes. It does not read provider auth files or credentials.
- The model sheet at `~/.config/pes/models.md` contains provider and model names, not secrets.
- The installer writes only PES-owned paths and records what it owns. Uninstall removes only verified PES files and preserves user changes.
- `doctor` writes no PES files, but starting the Codex app-server can refresh a Git marketplace.
- Backups record managed paths and replace credential-shaped keys and values with markers. They can still contain configuration and paths, so treat a backup as private.
- PES has no server and no telemetry. Content the agent reads goes to your model provider under your provider's terms.

## Disclosure

The maintainer will acknowledge a report, investigate, and coordinate a fix and disclosure date with the reporter. Do not publish details before a fix is available unless the maintainer agrees.

This policy is not legal advice, and an automated scan is not a substitute for a security review.
