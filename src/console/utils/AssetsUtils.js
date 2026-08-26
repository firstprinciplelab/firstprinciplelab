'use strict';

// src/console/utils/AssetsUtils.js
// Zero-dependency assets publish/watch utilities (streaming + non-blocking)

import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream, watch as fsWatch } from 'node:fs';
import { pipeline } from 'node:stream/promises';

import { createConfig } from '#config';

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function parseBool(v, def = false) {
  if (v === undefined || v === null) return def;
  if (v === true) return true;
  const s = String(v).trim().toLowerCase();
  if (!s) return def;
  if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
  return true;
}

export function toNumber(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeMount(m) {
  let s = String(m ?? '/assets').trim();
  if (!s.startsWith('/')) s = '/' + s;
  s = s.replace(/\/+$/, '');
  return s === '' ? '/' : s;
}

export function normalizeConcurrency(v) {
  const cpu = os.cpus?.()?.length || 2;
  const dflt = Math.max(2, Math.min(64, cpu * 8));
  const n = toNumber(v, dflt);
  return Math.max(2, Math.min(256, Math.floor(n)));
}

export function normalizeDebounceMs(v) {
  const n = toNumber(v, 50);
  return Math.max(10, Math.min(2000, Math.floor(n)));
}

export function resolveProjectRoot(app, flags = {}) {
  if (flags?.cwd) return path.resolve(String(flags.cwd));
  if (app?.rootPath) return String(app.rootPath);

  const bp = app?.basePath;
  if (typeof bp === 'function') {
    const got = bp();
    if (got) return String(got);
  }
  if (typeof bp === 'string' && bp) return bp;

  return process.cwd();
}

async function detectConfigDirs(cwd) {
  const candidates = ['config', 'app/config'];
  const dirs = [];

  for (const rel of candidates) {
    try {
      const st = await fs.stat(path.join(cwd, rel));
      if (st.isDirectory()) dirs.push(rel);
    } catch (e) {
      if (e?.code !== 'ENOENT' && e?.code !== 'ENOTDIR') throw e;
    }
  }

  if (!dirs.length) dirs.push('config'); // legacy-friendly
  return dirs;
}

export async function loadConfigForCwd(cwd) {
  const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';

  const config = createConfig();
  const dirs = await detectConfigDirs(cwd);

  await config.boot({
    cwd,
    dirs,
    env,
    watch: false,
    envOverlay: true,
    strict: false,
  });

  return config;
}

export async function resolveAssetsPaths({ cwd, flags = {} }) {
  let config = null;
  try {
    config = await loadConfigForCwd(cwd);
  } catch {
    config = null; // fall back to defaults
  }

  const appCfg = config?.get ? (config.get('app') || {}) : {};
  const assetsCfg = config?.get ? (config.get('assets') || appCfg.assets || {}) : {};

  const mount = normalizeMount(flags.mount ?? assetsCfg.mount ?? assetsCfg.path ?? '/assets');

  // Source root (authoring)
  const sourceCfg = isPlainObject(assetsCfg.source) ? assetsCfg.source : {};
  const sourceRaw = flags.source ?? sourceCfg.root ?? sourceCfg.path ?? 'resources/assets';
  const sourceStr = String(sourceRaw || 'resources/assets');
  const sourceRoot = path.isAbsolute(sourceStr) ? sourceStr : path.join(cwd, sourceStr);

  // Public root
  const publicRootRaw =
    flags.publicRoot ??
    assetsCfg.publicRoot ??
    assetsCfg.publicPath ??
    appCfg.publicPath ??
    'public';

  const publicRootStr = String(publicRootRaw || 'public');
  const publicRoot = path.isAbsolute(publicRootStr) ? publicRootStr : path.join(cwd, publicRootStr);

  // Destination (served assets dir)
  const diskSubdirRaw =
    flags.diskSubdir ??
    assetsCfg.diskSubdir ??
    assetsCfg.publicSubdir ??
    assetsCfg.dir ??
    mount.replace(/^\//, '');

  const diskSubdir = String(diskSubdirRaw || '').replace(/^\/+/, '').replace(/\/+$/, '');
  const defaultDestRoot = diskSubdir ? path.join(publicRoot, diskSubdir) : publicRoot;

  const destRaw = flags.dest ?? flags.destination ?? flags.out ?? null;
  const destRoot = destRaw
    ? (path.isAbsolute(String(destRaw)) ? String(destRaw) : path.join(cwd, String(destRaw)))
    : defaultDestRoot;

  return {
    config,
    appCfg,
    assetsCfg,
    mount,
    sourceRoot,
    publicRoot,
    destRoot,
    diskSubdir,
  };
}

async function safeStat(p) {
  try {
    return await fs.stat(p);
  } catch (e) {
    if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return null;
    throw e;
  }
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function copyAtomic(srcAbs, dstAbs, srcSt) {
  await ensureDir(path.dirname(dstAbs));

  const nonce = crypto.randomBytes(4).toString('hex');
  const tmp = `${dstAbs}.tmp-${process.pid}-${nonce}`;

  try {
    await pipeline(
      createReadStream(srcAbs),
      createWriteStream(tmp, { flags: 'w' })
    );

    // Windows rename doesn't always overwrite
    await fs.rm(dstAbs, { force: true });

    await fs.rename(tmp, dstAbs);

    // preserve timestamps to speed up future changed-detection
    if (srcSt) {
      try {
        await fs.utimes(dstAbs, srcSt.atime, srcSt.mtime);
      } catch {
        // ignore
      }
    }
  } catch (e) {
    try { await fs.rm(tmp, { force: true }); } catch {}
    throw e;
  }
}

async function* walkFiles(rootAbs) {
  const root = path.resolve(rootAbs);
  const stack = [root];

  while (stack.length) {
    const dir = stack.pop();
    let dh;

    try {
      dh = await fs.opendir(dir);
    } catch (e) {
      if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') continue;
      throw e;
    }

    for await (const ent of dh) {
      const abs = path.join(dir, ent.name);
      if (ent.isDirectory()) stack.push(abs);
      else if (ent.isFile()) yield abs;
    }
  }
}

async function concurrentForEach(iterable, limit, fn) {
  const executing = new Set();

  for await (const item of iterable) {
    const p = Promise.resolve().then(() => fn(item));
    executing.add(p);
    p.finally(() => executing.delete(p));

    if (executing.size >= limit) {
      await Promise.race(executing);
    }
  }

  await Promise.all(executing);
}

async function removeEmptyParents(rootDir, fileOrDirAbs) {
  let cur = path.dirname(fileOrDirAbs);
  const root = path.resolve(rootDir);

  while (true) {
    const r = path.resolve(cur);
    if (r === root) break;
    if (!r.startsWith(root + path.sep)) break;

    try {
      await fs.rmdir(r);
    } catch {
      break;
    }

    cur = path.dirname(r);
  }
}

function isChanged(dstSt, srcSt) {
  if (!dstSt) return true;
  if (dstSt.size !== srcSt.size) return true;

  // small grace to avoid FS timestamp precision mismatch
  if ((dstSt.mtimeMs + 1) < srcSt.mtimeMs) return true;

  return false;
}

export async function publishAssets({
  sourceRoot,
  destRoot,
  clean = false,
  concurrency,
  dryRun = false,
} = {}) {
  const conc = normalizeConcurrency(concurrency);

  const srcSt = await safeStat(sourceRoot);
  if (!srcSt || !srcSt.isDirectory()) {
    throw new Error(`[assets] Source assets folder not found: ${sourceRoot}`);
  }

  if (clean) {
    await fs.rm(destRoot, { recursive: true, force: true });
  }

  await ensureDir(destRoot);

  let copied = 0;
  let skipped = 0;

  await concurrentForEach(walkFiles(sourceRoot), conc, async (srcAbs) => {
    const rel = path.relative(sourceRoot, srcAbs);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return;

    const dstAbs = path.join(destRoot, rel);

    const st = await safeStat(srcAbs);
    if (!st || !st.isFile()) return;

    const dstSt = await safeStat(dstAbs);
    if (!isChanged(dstSt, st)) {
      skipped++;
      return;
    }

    if (!dryRun) await copyAtomic(srcAbs, dstAbs, st);
    copied++;
  });

  return { copied, skipped, sourceRoot, destRoot };
}

async function syncOne({ sourceRoot, destRoot, absPath, concurrency, dryRun }) {
  const rel = path.relative(sourceRoot, absPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return;

  const dstAbs = path.join(destRoot, rel);

  const st = await safeStat(absPath);

  // Removed -> remove destination counterpart
  if (!st) {
    await fs.rm(dstAbs, { recursive: true, force: true });
    await removeEmptyParents(destRoot, dstAbs);
    return;
  }

  // Directory -> sync its subtree (copy only changed files)
  if (st.isDirectory()) {
    await concurrentForEach(walkFiles(absPath), concurrency, async (fileAbs) => {
      const r = path.relative(sourceRoot, fileAbs);
      if (!r || r.startsWith('..') || path.isAbsolute(r)) return;

      const dst = path.join(destRoot, r);

      const srcSt = await safeStat(fileAbs);
      if (!srcSt || !srcSt.isFile()) return;

      const dstSt = await safeStat(dst);
      if (!isChanged(dstSt, srcSt)) return;

      if (!dryRun) await copyAtomic(fileAbs, dst, srcSt);
    });
    return;
  }

  // File -> sync
  if (!st.isFile()) return;

  const dstSt = await safeStat(dstAbs);
  if (!isChanged(dstSt, st)) return;

  if (!dryRun) await copyAtomic(absPath, dstAbs, st);
}

export async function watchAssets({
  sourceRoot,
  destRoot,
  clean = false,
  concurrency,
  debounceMs = 50,
  dryRun = false,
  onLog,
  onError,
} = {}) {
  const conc = normalizeConcurrency(concurrency);
  const debounce = normalizeDebounceMs(debounceMs);

  const srcSt = await safeStat(sourceRoot);
  if (!srcSt || !srcSt.isDirectory()) {
    throw new Error(`[assets:watch] Source assets folder not found: ${sourceRoot}`);
  }

  if (clean) {
    await fs.rm(destRoot, { recursive: true, force: true });
  }
  await ensureDir(destRoot);

  // Initial sync
  const initial = await publishAssets({
    sourceRoot,
    destRoot,
    clean: false,
    concurrency: conc,
    dryRun,
  });

  onLog?.(
    `[assets:watch] Initial sync done. copied=${initial.copied} skipped=${initial.skipped}`
  );

  const watchers = new Map(); // dirAbs -> FSWatcher

  let pending = new Set();
  let timer = null;
  let rescanRequested = false;

  const closeWatcher = (dirAbs) => {
    const w = watchers.get(dirAbs);
    if (!w) return;
    try { w.close(); } catch {}
    watchers.delete(dirAbs);
  };

  const schedule = (absPath, requestRescan = false) => {
    if (requestRescan) rescanRequested = true;
    pending.add(absPath);

    if (timer) return;

    timer = setTimeout(async () => {
      const batch = pending;
      pending = new Set();
      timer = null;

      try {
        for (const p of batch) {
          await syncOne({
            sourceRoot,
            destRoot,
            absPath: p,
            concurrency: conc,
            dryRun,
          });
        }

        if (rescanRequested) {
          rescanRequested = false;
          await reconcileWatchers();
        }
      } catch (e) {
        onError?.(e);
      }
    }, debounce);
  };

  const watchDir = async (dirAbs) => {
    const abs = path.resolve(dirAbs);
    if (watchers.has(abs)) return;

    let w;
    try {
      w = fsWatch(abs, { persistent: true }, (eventType, filename) => {
        if (!filename) {
          // Some platforms omit filename -> rescan dir
          schedule(abs, true);
          return;
        }

        const target = path.join(abs, String(filename));
        schedule(target, eventType === 'rename');
      });
    } catch {
      return;
    }

    w.on('error', () => {
      closeWatcher(abs);
      schedule(abs, true);
    });

    watchers.set(abs, w);
  };

  const scanDirs = async (rootAbs) => {
    const root = path.resolve(rootAbs);
    const stack = [root];

    while (stack.length) {
      const dir = stack.pop();

      const st = await safeStat(dir);
      if (!st || !st.isDirectory()) continue;

      await watchDir(dir);

      let dh;
      try {
        dh = await fs.opendir(dir);
      } catch {
        continue;
      }

      for await (const ent of dh) {
        if (!ent.isDirectory()) continue;
        stack.push(path.join(dir, ent.name));
      }
    }
  };

  const reconcileWatchers = async () => {
    await scanDirs(sourceRoot);

    for (const dirAbs of watchers.keys()) {
      const st = await safeStat(dirAbs);
      if (!st || !st.isDirectory()) closeWatcher(dirAbs);
    }
  };

  await reconcileWatchers();

  onLog?.(`[assets:watch] Watching ${sourceRoot} -> ${destRoot}`);

  return {
    stop: async () => {
      for (const dirAbs of watchers.keys()) closeWatcher(dirAbs);
    },
  };
}
