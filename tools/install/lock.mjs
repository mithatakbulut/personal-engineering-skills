// A minimal per-installation lock shared by PES mutations. It is not an OS
// transaction and does not lock out a provider that is already writing; it
// orders PES install, uninstall, backup, and restore runs. An active owner is
// never displaced because its timestamp is old.
import { closeSync, constants, copyFileSync, existsSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";

export const LOCK_STALE_MS = 10 * 60 * 1000;
export const LOCK_WAIT_MS = 100;
export const LOCK_TRIES = 50;
export const HOME_LOCK = ".pes-home.lock";

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
};

function owner(lock) {
  try {
    const info = JSON.parse(readFileSync(lock, "utf8"));
    return { pid: info.pid, at: Date.parse(info.at), validPid: Number.isInteger(info.pid) && info.pid > 0 };
  } catch {
    // Written by an older installer, or truncated by a crash.
    return { pid: undefined, at: statSync(lock, { throwIfNoEntry: false })?.mtimeMs, validPid: false };
  }
}

// A valid pid decides ownership. Age alone never reclaims a live owner.
function stale(info) {
  if (info.validPid) return !alive(info.pid);
  return !Number.isFinite(info.at) || Date.now() - info.at > LOCK_STALE_MS;
}

function create(lock) {
  const fd = openSync(lock, "wx", 0o600);
  try {
    writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  } finally {
    closeSync(fd);
  }
}

function writeTemp(lock) {
  const temp = `${lock}.new-${process.pid}-${randomUUID()}`;
  writeFileSync(temp, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), { flag: "wx", mode: 0o600 });
  return temp;
}

// Replace an existing stale lock atomically. There is no free path between
// removal and creation, so a contender cannot acquire an empty window.
function replace(lock) {
  const temp = writeTemp(lock);
  try {
    renameSync(temp, lock);
  } finally {
    rmSync(temp, { force: true });
  }
}

// Guard takeover is serialized by a meta guard that is never auto-reclaimed.
// A stale meta guard therefore fails closed instead of allowing two guard
// takeovers. Lock and guard replacement use an atomic rename over the existing
// path, so there is no free window for a contender to slip into.
function claimReclaim(lock) {
  const guard = `${lock}.reclaim`;
  try {
    create(guard);
    return true;
  } catch (err) {
    if (err?.code !== "EEXIST") throw err;
  }
  if (!stale(owner(guard))) return false;
  const meta = `${guard}.claim`;
  try {
    create(meta);
  } catch (err) {
    if (err?.code !== "EEXIST") throw err;
    if (stale(owner(meta))) {
      throw new Error(`${meta} is a stale reclaim guard, so no PES operation can reclaim ${lock}; remove ${meta} after confirming no PES operation is running`);
    }
    return false;
  }
  try {
    if (!stale(owner(guard))) return false;
    replace(guard);
    return true;
  } finally {
    try {
      if (JSON.parse(readFileSync(meta, "utf8")).pid === process.pid) rmSync(meta, { force: true });
    } catch {
      // Meta guard already removed or replaced.
    }
  }
}

export function acquireLock(dir, name) {
  const lock = join(dir, name);
  for (let attempt = 0; ; attempt++) {
    try {
      create(lock);
      break;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      const info = owner(lock);
      if (stale(info)) {
        if (!claimReclaim(lock)) {
          if (attempt >= LOCK_TRIES) {
            const holder = info.validPid ? `pid ${info.pid}` : "another process";
            throw new Error(`${lock} is held by ${holder}, so another PES operation is running; rerun when it finishes`);
          }
          sleep(LOCK_WAIT_MS);
          continue;
        }
        const guard = `${lock}.reclaim`;
        try {
          // Re-read under the guard; a live owner that appeared after our first
          // read is never replaced.
          const again = owner(lock);
          if (!stale(again)) {
            if (attempt >= LOCK_TRIES) {
              const holder = again.validPid ? `pid ${again.pid}` : "another process";
              throw new Error(`${lock} is held by ${holder}, so another PES operation is running; rerun when it finishes`);
            }
            sleep(LOCK_WAIT_MS);
            continue;
          }
          if (owner(guard).pid !== process.pid) {
            if (attempt >= LOCK_TRIES) throw new Error(`${lock} is held by another PES operation; rerun when it finishes`);
            sleep(LOCK_WAIT_MS);
            continue;
          }
          replace(lock);
          break;
        } finally {
          try {
            if (JSON.parse(readFileSync(guard, "utf8")).pid === process.pid) rmSync(guard, { force: true });
          } catch {
            // Guard already removed.
          }
        }
      }
      if (attempt >= LOCK_TRIES) {
        const holder = info.validPid ? `pid ${info.pid}` : "another process";
        throw new Error(`${lock} is held by ${holder}, so another PES operation is running; rerun when it finishes`);
      }
      sleep(LOCK_WAIT_MS);
    }
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    // Never delete a lock that a later owner acquired after ours.
    try {
      if (JSON.parse(readFileSync(lock, "utf8")).pid === process.pid) rmSync(lock, { force: true });
    } catch {
      // A missing or unreadable lock is already released.
    }
  };
}

export function withLock(dir, name, fn) {
  const release = acquireLock(dir, name);
  try {
    return fn();
  } finally {
    release();
  }
}

export async function withLockAsync(dir, name, fn) {
  const release = acquireLock(dir, name);
  try {
    return await fn();
  } finally {
    release();
  }
}

// Every PES mutation for a home takes the same home lock, in path order when
// several homes are involved. Provider CLIs still own their own state, and an
// external writer that ignores this lock can still race; see the validation
// report for that limit.
export function acquireHomeLocks(homes) {
  // An absent home has nothing to lock and must not be created by a backup.
  const dirs = [...new Set(homes.map((home) => resolve(home.dir)))].filter((dir) => existsSync(dir)).sort();
  const releases = [];
  try {
    for (const dir of dirs) releases.push(acquireLock(dir, HOME_LOCK));
    return () => {
      for (const release of releases.reverse()) release();
    };
  } catch (err) {
    for (const release of releases.reverse()) release();
    throw err;
  }
}

export function withHomeLocks(homes, fn) {
  const release = acquireHomeLocks(homes);
  try {
    return fn();
  } finally {
    release();
  }
}

export async function withHomeLocksAsync(homes, fn) {
  const release = acquireHomeLocks(homes);
  try {
    return await fn();
  } finally {
    release();
  }
}
