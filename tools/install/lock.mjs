// A minimal per-installation lock shared by the installers. It is not an OS
// transaction and does not lock out an external writer; it makes two PES runs
// converge instead of racing, and it refuses rather than deleting a live
// owner's lock.
import { closeSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const LOCK_STALE_MS = 10 * 60 * 1000;
export const LOCK_WAIT_MS = 100;
export const LOCK_TRIES = 50;

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function staleInfo(lock) {
  let holder = "another process";
  let at;
  try {
    const info = JSON.parse(readFileSync(lock, "utf8"));
    if (info.pid) holder = `pid ${info.pid}`;
    at = Date.parse(info.at);
  } catch {
    // Written by an older installer, or truncated by a crash.
  }
  if (!Number.isFinite(at)) at = statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
  return { stale: !Number.isFinite(at) || Date.now() - at > LOCK_STALE_MS, holder };
}

export function withLock(dir, name, fn) {
  const lock = join(dir, name);
  for (let attempt = 0; ; attempt++) {
    try {
      const fd = openSync(lock, "wx", 0o600);
      writeFileSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
      closeSync(fd);
      break;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      const info = staleInfo(lock);
      if (info.stale) {
        rmSync(lock, { force: true });
        continue;
      }
      if (attempt >= LOCK_TRIES) throw new Error(`${lock} is held by ${info.holder}, so another PES install is running; rerun when it finishes`);
      sleep(LOCK_WAIT_MS);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lock, { force: true });
  }
}
