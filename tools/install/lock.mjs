// A minimal per-installation lock shared by PES mutations. It is not an OS
// transaction and does not lock out a provider that is already writing; it
// orders PES install, uninstall, backup, and restore runs. An active owner is
// never displaced because its timestamp is old.
import { closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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

// Only one process may reclaim a stale lock. The guard is a separate
// exclusive file; a live guard is never removed by age.
function claimReclaim(lock) {
  const guard = `${lock}.reclaim`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      create(guard);
      return true;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      const info = owner(guard);
      if (!stale(info)) return false;
      try {
        rmSync(guard, { force: true });
      } catch {
        return false;
      }
    }
  }
  return false;
}

const sameOwner = (a, b) => a.validPid === b.validPid && a.pid === b.pid && a.at === b.at;

// Acquire `dir/name` and return an idempotent release. A stale lock is moved
// aside before creation, so two recoveries cannot both win the rename.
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
          // read is never moved aside.
          const again = owner(lock);
          if (!stale(again)) {
            if (attempt >= LOCK_TRIES) {
              const holder = again.validPid ? `pid ${again.pid}` : "another process";
              throw new Error(`${lock} is held by ${holder}, so another PES operation is running; rerun when it finishes`);
            }
            sleep(LOCK_WAIT_MS);
            continue;
          }
          const aside = `${lock}.stale-${process.pid}-${randomUUID()}`;
          try {
            renameSync(lock, aside);
          } catch (moveError) {
            if (moveError?.code === "ENOENT") continue;
            throw moveError;
          }
          // If the path changed under us, the renamed entry is not the stale
          // owner we inspected. Put it back and retry instead of deleting a
          // live lock.
          if (!sameOwner(owner(aside), again)) {
            try {
              renameSync(aside, lock);
            } catch {
              // A new owner is already at the path; leave the aside entry for
              // inspection rather than overwriting it.
            }
            continue;
          }
          try {
            create(lock);
          } catch (createError) {
            try {
              renameSync(aside, lock);
            } catch {
              // See above.
            }
            if (createError?.code === "EEXIST") continue;
            throw createError;
          }
          rmSync(aside, { force: true });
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
