'use strict';

// src/console/utils/StorageLinkUtils.js
// Zero-dependency, production-grade filesystem-link helpers for RawNode Console.

import path from 'node:path';
import {
  access,
  cp,
  lstat,
  mkdir,
  readlink,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  unlink,
} from 'node:fs/promises';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

export function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'number') return value !== 0;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

export function safeName(value, fallback = 'storage') {
  const out = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.:-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return out || fallback;
}

export function slash(value) {
  return String(value || '').replace(/\\/g, '/');
}

export function normalizeUrlPath(value, fallback = '/') {
  let out = slash(String(value || fallback || '/').trim());
  if (!out.startsWith('/')) out = `/${out}`;
  return out.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
}

export function resolveAppRoot(app) {
  if (typeof app?.rootPath === 'string' && app.rootPath) return path.resolve(app.rootPath);
  if (typeof app?.basePath === 'string' && app.basePath) return path.resolve(app.basePath);
  if (typeof app?.basePath === 'function') {
    try {
      const value = app.basePath();
      if (value) return path.resolve(String(value));
    } catch {}
  }
  return process.cwd();
}

function deepGet(obj, key, fallback = undefined) {
  if (!obj || typeof key !== 'string' || !key) return fallback;
  const parts = key.split('.').filter(Boolean);
  let cur = obj;
  for (const part of parts) {
    if (cur == null) return fallback;
    cur = cur[part];
  }
  return cur === undefined ? fallback : cur;
}

export function configGet(app, key, fallback = undefined) {
  try {
    const config = typeof app?.resolve === 'function' ? app.resolve('config') : null;
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
    return deepGet(config, key, fallback);
  } catch {
    return fallback;
  }
}

export function absolutize(root, maybePath) {
  const raw = String(maybePath || '').trim();
  if (!raw) return '';
  return path.resolve(root, raw);
}

export function isInside(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function relativeLinkSource(sourceAbs, targetAbs) {
  const rel = path.relative(path.dirname(targetAbs), sourceAbs) || '.';
  return slash(rel);
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function safeRealpath(filePath) {
  try {
    return await realpath(filePath);
  } catch {
    return null;
  }
}

async function statIfExists(filePath) {
  try {
    return await stat(filePath);
  } catch {
    return null;
  }
}

async function lstatIfExists(filePath) {
  try {
    return await lstat(filePath);
  } catch {
    return null;
  }
}

function asArrayLinks(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([name, value]) => ({ name, ...(value || {}) }));
  }
  return [];
}

export function defaultStorageLinks() {
  return {
    storage: {
      enabled: parseBool(process.env.FS_LINK_STORAGE_ENABLED, true),
      source: process.env.FS_LINK_STORAGE_SOURCE || process.env.FS_PUBLIC_ROOT || 'public/storage',
      target: process.env.FS_LINK_STORAGE_TARGET || 'public/assets/images',
      url: process.env.FS_LINK_STORAGE_URL || '/assets/images',
      strategy: process.env.FS_LINK_STRATEGY || 'symlink',
      relative: parseBool(process.env.FS_LINK_RELATIVE, true),
      copyOnUnsupported: parseBool(process.env.FS_LINK_COPY_ON_UNSUPPORTED, true),
      createSource: parseBool(process.env.FS_LINK_CREATE_SOURCE, true),
      required: true,
    },
  };
}

export function resolveStorageLinks(app, overrides = {}) {
  const root = path.resolve(overrides.root || resolveAppRoot(app));
  const filesystem = configGet(app, 'filesystem', {}) || {};
  const configured = filesystem.links && Object.keys(filesystem.links || {}).length
    ? filesystem.links
    : defaultStorageLinks();

  const links = asArrayLinks(configured)
    .filter((link) => link && parseBool(link.enabled, true))
    .map((link) => {
      const name = safeName(link.name || link.key || 'storage');
      const source = String(overrides.from || link.source || link.from || '').trim();
      const target = String(overrides.to || link.target || link.to || '').trim();
      if (!source || !target) {
        const error = new Error(`[storage:link] Link [${name}] requires both source and target.`);
        error.code = 'INVALID_STORAGE_LINK_CONFIG';
        throw error;
      }

      const sourceAbs = path.resolve(root, source);
      const targetAbs = path.resolve(root, target);
      const strategy = String(overrides.strategy || link.strategy || link.mode || 'symlink').toLowerCase();

      return Object.freeze({
        name,
        root,
        source,
        target,
        sourceAbs,
        targetAbs,
        url: normalizeUrlPath(overrides.url || link.url || link.publicUrl || '/'),
        strategy,
        relative: parseBool(overrides.relative, parseBool(link.relative, true)),
        copyOnUnsupported: parseBool(overrides.copyOnUnsupported, parseBool(link.copyOnUnsupported, true)),
        createSource: parseBool(overrides.createSource, parseBool(link.createSource, true)),
        required: parseBool(link.required, false),
        metadata: link.metadata || {},
      });
    });

  const name = safeName(overrides.name || '', '');
  if (!name || name === 'all') return links;
  return links.filter((link) => link.name === name);
}

export function resolveAdHocLink(app, overrides = {}) {
  const root = path.resolve(overrides.root || resolveAppRoot(app));
  const name = safeName(overrides.name || 'custom');
  const source = String(overrides.from || overrides.source || '').trim();
  const target = String(overrides.to || overrides.target || '').trim();
  if (!source || !target) {
    const error = new Error('Ad-hoc storage link requires --from and --to.');
    error.code = 'INVALID_ADHOC_LINK';
    throw error;
  }

  return [Object.freeze({
    name,
    root,
    source,
    target,
    sourceAbs: path.resolve(root, source),
    targetAbs: path.resolve(root, target),
    url: normalizeUrlPath(overrides.url || '/'),
    strategy: String(overrides.strategy || 'symlink').toLowerCase(),
    relative: parseBool(overrides.relative, true),
    copyOnUnsupported: parseBool(overrides.copyOnUnsupported, true),
    createSource: parseBool(overrides.createSource, true),
    required: true,
    metadata: {},
  })];
}

export function selectLinks(app, overrides = {}) {
  if (overrides.from || overrides.to) return resolveAdHocLink(app, overrides);
  return resolveStorageLinks(app, overrides);
}

export async function inspectStorageLink(link) {
  const sourceStat = await statIfExists(link.sourceAbs);
  const sourceReal = sourceStat ? await safeRealpath(link.sourceAbs) : null;
  const targetLstat = await lstatIfExists(link.targetAbs);
  let targetKind = 'missing';
  let linkValue = null;
  let resolvedTarget = null;
  let targetReal = null;
  let pointsToSource = false;
  let broken = false;

  if (targetLstat) {
    if (targetLstat.isSymbolicLink()) {
      targetKind = 'symlink';
      try {
        linkValue = await readlink(link.targetAbs);
        resolvedTarget = path.resolve(path.dirname(link.targetAbs), linkValue);
        targetReal = await safeRealpath(link.targetAbs);
        pointsToSource = !!sourceReal && !!targetReal && sourceReal === targetReal;
        broken = !targetReal;
      } catch {
        broken = true;
      }
    } else if (targetLstat.isDirectory()) {
      targetKind = 'directory';
      targetReal = await safeRealpath(link.targetAbs);
      pointsToSource = !!sourceReal && !!targetReal && sourceReal === targetReal;
    } else if (targetLstat.isFile()) {
      targetKind = 'file';
    } else {
      targetKind = 'other';
    }
  }

  let status = 'missing';
  if (!sourceStat) status = 'source-missing';
  else if (!targetLstat) status = 'not-linked';
  else if (targetKind === 'symlink' && pointsToSource) status = 'linked';
  else if (targetKind === 'symlink' && broken) status = 'broken';
  else if (pointsToSource) status = 'linked';
  else status = 'conflict';

  return {
    name: link.name,
    status,
    sourceExists: !!sourceStat,
    sourceIsDirectory: !!sourceStat?.isDirectory?.(),
    targetExists: !!targetLstat,
    targetKind,
    source: link.source,
    target: link.target,
    sourceAbs: link.sourceAbs,
    targetAbs: link.targetAbs,
    url: link.url,
    strategy: link.strategy,
    relative: link.relative,
    linkValue,
    resolvedTarget,
    sourceReal,
    targetReal,
    pointsToSource,
    broken,
  };
}

async function ensureSafeProjectPaths(link, options = {}) {
  if (parseBool(options.allowOutsideRoot, false)) return;
  for (const [label, value] of [['source', link.sourceAbs], ['target', link.targetAbs]]) {
    if (!isInside(link.root, value)) {
      const error = new Error(`[storage:link] Refusing ${label} outside app root: ${value}. Use --allow-outside-root to override intentionally.`);
      error.code = 'OUTSIDE_APP_ROOT';
      throw error;
    }
  }
}

async function backupTarget(targetAbs) {
  const backupPath = `${targetAbs}.backup-${timestamp()}`;
  await rename(targetAbs, backupPath);
  return backupPath;
}

async function removeTarget(targetAbs, options = {}) {
  const target = await lstatIfExists(targetAbs);
  if (!target) return { removed: false };
  if (target.isSymbolicLink()) {
    await unlink(targetAbs);
    return { removed: true, mode: 'unlink' };
  }
  if (!parseBool(options.dangerouslyDeleteTarget, false)) {
    const error = new Error(`[storage:link] Target exists and is not a symlink: ${targetAbs}. Use --backup or --dangerously-delete-target with --force.`);
    error.code = 'TARGET_CONFLICT';
    throw error;
  }
  await rm(targetAbs, { recursive: true, force: true });
  return { removed: true, mode: 'rm' };
}

async function copyRecursive(sourceAbs, targetAbs, options = {}) {
  await cp(sourceAbs, targetAbs, {
    recursive: true,
    force: parseBool(options.force, false),
    errorOnExist: !parseBool(options.force, false),
    preserveTimestamps: true,
  });
}

export async function createStorageLink(link, options = {}) {
  await ensureSafeProjectPaths(link, options);

  const dryRun = parseBool(options.dryRun, false);
  const force = parseBool(options.force, false);
  const backup = parseBool(options.backup, true);
  const verify = parseBool(options.verify, true);
  const createSource = parseBool(options.createSource, link.createSource);
  const copyOnUnsupported = parseBool(options.copyOnUnsupported, link.copyOnUnsupported);
  const relative = parseBool(options.relative, link.relative);
  const strategy = String(options.strategy || link.strategy || 'symlink').toLowerCase();

  const before = await inspectStorageLink(link);

  if (!before.sourceExists && !createSource) {
    const error = new Error(`[storage:link] Source does not exist: ${link.sourceAbs}`);
    error.code = 'SOURCE_MISSING';
    error.status = before;
    throw error;
  }

  if (before.status === 'linked' && !force) {
    return { ok: true, action: 'noop', reason: 'already-linked', before, after: before, link };
  }

  const symlinkType = process.platform === 'win32' ? 'junction' : 'dir';
  const symlinkSource = relative ? relativeLinkSource(link.sourceAbs, link.targetAbs) : link.sourceAbs;
  const plan = { strategy, symlinkType, symlinkSource, copyOnUnsupported };

  if (dryRun) {
    return { ok: true, action: 'plan', dryRun: true, before, after: before, plan, link };
  }

  if (!before.sourceExists && createSource) {
    await mkdir(link.sourceAbs, { recursive: true });
  }

  await mkdir(path.dirname(link.targetAbs), { recursive: true });

  let backupPath = null;
  const current = await inspectStorageLink(link);
  if (current.targetExists) {
    if (current.status === 'linked') {
      if (force) await removeTarget(link.targetAbs, { dangerouslyDeleteTarget: false });
      else return { ok: true, action: 'noop', reason: 'already-linked', before, after: current, link };
    } else if (!force) {
      const error = new Error(`[storage:link] Target already exists and does not point to source: ${link.targetAbs}. Use --force, --backup, or choose another target.`);
      error.code = 'TARGET_CONFLICT';
      error.status = current;
      throw error;
    } else if (backup && current.targetKind !== 'symlink') {
      backupPath = await backupTarget(link.targetAbs);
    } else {
      await removeTarget(link.targetAbs, options);
    }
  }

  let action = strategy;
  try {
    if (strategy === 'copy' || strategy === 'mirror') {
      await copyRecursive(link.sourceAbs, link.targetAbs, { force: true });
      action = 'copy';
    } else if (strategy === 'junction') {
      await symlink(link.sourceAbs, link.targetAbs, 'junction');
      action = 'junction';
    } else {
      await symlink(symlinkSource, link.targetAbs, symlinkType);
      action = 'symlink';
    }
  } catch (error) {
    const unsupported = ['EPERM', 'EACCES', 'ENOTSUP', 'EINVAL'].includes(error?.code);
    if (!copyOnUnsupported || strategy === 'copy' || !unsupported) throw error;
    await copyRecursive(link.sourceAbs, link.targetAbs, { force: true });
    action = 'copy-fallback';
  }

  const after = await inspectStorageLink(link);
  if (verify && action !== 'copy' && action !== 'copy-fallback' && after.status !== 'linked') {
    const error = new Error(`[storage:link] Link verification failed for ${link.name}: ${after.status}`);
    error.code = 'LINK_VERIFY_FAILED';
    error.before = before;
    error.after = after;
    throw error;
  }

  return { ok: true, action, before, after, backupPath, plan, link };
}

export async function unlinkStorageLink(link, options = {}) {
  await ensureSafeProjectPaths(link, options);

  const dryRun = parseBool(options.dryRun, false);
  const force = parseBool(options.force, false);
  const before = await inspectStorageLink(link);

  if (!before.targetExists) {
    return { ok: true, action: 'noop', reason: 'target-missing', before, after: before, link };
  }

  if (before.targetKind !== 'symlink' && !force) {
    const error = new Error(`[storage:unlink] Refusing to remove non-symlink target: ${link.targetAbs}. Use --force --dangerously-delete-target only when intentional.`);
    error.code = 'TARGET_NOT_SYMLINK';
    error.status = before;
    throw error;
  }

  if (dryRun) {
    return { ok: true, action: 'plan-unlink', dryRun: true, before, after: before, link };
  }

  await removeTarget(link.targetAbs, options);
  const after = await inspectStorageLink(link);
  return { ok: true, action: 'unlink', before, after, link };
}

export function summarizeLinkResult(result) {
  const after = result.after || result.before || {};
  return {
    name: result.link?.name || after.name,
    action: result.action,
    status: after.status,
    source: result.link?.source || after.source,
    target: result.link?.target || after.target,
    url: result.link?.url || after.url,
    backup: result.backupPath ? slash(result.backupPath) : '',
  };
}

export function tableRowsForLinks(items) {
  return [
    ['Name', 'Status', 'Source', 'Target', 'URL'],
    ...items.map((item) => {
      const row = item.after || item.before || item;
      const link = item.link || item;
      return [
        link.name || row.name || '',
        row.status || item.status || '',
        slash(link.source || row.source || ''),
        slash(link.target || row.target || ''),
        link.url || row.url || '',
      ];
    }),
  ];
}
