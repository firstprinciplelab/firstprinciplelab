'use strict';

import path from 'node:path';
import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import {
  generationError,
  inside,
  normalizePathSegment,
  relativeUnix,
  resolveProjectRoot,
  safeResolve,
} from './support.js';

function transactionId() {
  return `${Date.now()}-${process.pid}-${randomBytes(6).toString('hex')}`;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Uses RawNode Console's durable generation engine when available and retains a
 * zero-dependency native implementation for standalone RawMongo consumers.
 */
export class GenerationCoordinator {
  constructor(source = null, options = {}) {
    this.source = source;
    this.root = resolveProjectRoot(source, options);
    this.allowedRoots = new Set((options.allowedRoots || ['database', 'app', 'src', 'config'])
      .map((entry) => normalizePathSegment(entry)).filter(Boolean));
    this.followSymlinks = options.followSymlinks === true;
    this.fsync = options.fsync !== false;
    this.storage = path.resolve(options.storage || path.join(this.root, 'storage/framework/rawmongo/generation'));
    this.console = options.generationManager || safeResolve(source, 'console.generation', null);
  }

  createPlan(name = 'rawmongo:generation', metadata = {}) {
    if (this.console?.plan) {
      const plan = this.console.plan({
        name,
        root: this.root,
        metadata: { subsystem: 'rawmongo', ...metadata },
        followSymlinks: this.followSymlinks,
        fsync: this.fsync,
      });
      return { kind: 'console', plan, name, metadata };
    }
    return {
      kind: 'native',
      plan: new NativeGenerationPlan({
        name,
        root: this.root,
        storage: this.storage,
        allowedRoots: [...this.allowedRoots],
        followSymlinks: this.followSymlinks,
        fsync: this.fsync,
        metadata: { subsystem: 'rawmongo', ...metadata },
      }),
      name,
      metadata,
    };
  }

  path(relative) {
    const normalized = normalizePathSegment(relative);
    const first = normalized.split('/')[0];
    if (!this.allowedRoots.has(first)) {
      throw generationError(`RawMongo generation target root [${first || '(empty)'}] is not allowed.`, 'RAWMONGO_GENERATION_PATH_INVALID', {
        allowedRoots: [...this.allowedRoots],
        target: normalized,
      });
    }
    const target = path.resolve(this.root, normalized);
    if (!inside(this.root, target)) {
      throw generationError(`RawMongo generation target escapes the project root: ${target}`, 'RAWMONGO_GENERATION_PATH_INVALID');
    }
    return target;
  }

  write(wrapper, relative, content, options = {}) {
    const target = this.path(relative);
    if (wrapper.kind === 'console') {
      wrapper.plan.write(target, content, {
        overwrite: options.force === true || options.overwrite === true,
        force: options.force === true,
        mode: options.mode ?? 0o644,
        encoding: options.encoding || 'utf8',
        fsync: options.fsync ?? this.fsync,
      });
    } else {
      wrapper.plan.write(target, content, options);
    }
    return wrapper;
  }

  async execute(wrapper, options = {}) {
    if (wrapper.kind === 'console') {
      return await wrapper.plan.execute({
        dryRun: options.dryRun === true,
        diff: options.diff !== false,
        maxDiffLines: options.maxDiffLines,
      });
    }
    return await wrapper.plan.execute(options);
  }
}

export class NativeGenerationPlan {
  constructor(options = {}) {
    this.name = options.name || 'rawmongo:generation';
    this.root = path.resolve(options.root || process.cwd());
    this.storage = path.resolve(options.storage || path.join(this.root, 'storage/framework/rawmongo/generation'));
    this.allowedRoots = new Set((options.allowedRoots || ['database']).map((entry) => normalizePathSegment(entry)).filter(Boolean));
    this.followSymlinks = options.followSymlinks === true;
    this.fsync = options.fsync !== false;
    this.metadata = Object.freeze({ ...(options.metadata || {}) });
    this.operations = [];
  }

  write(target, content, options = {}) {
    const absolute = path.resolve(String(target));
    this.assertPath(absolute);
    if (this.operations.some((operation) => operation.target === absolute)) {
      throw generationError(`Generation plan already contains target: ${relativeUnix(this.root, absolute)}`, 'RAWMONGO_GENERATION_DUPLICATE_TARGET');
    }
    const bytes = Buffer.isBuffer(content) || content instanceof Uint8Array
      ? Buffer.from(content)
      : Buffer.from(String(content), options.encoding || 'utf8');
    this.operations.push(Object.freeze({
      type: 'write',
      target: absolute,
      content,
      bytes: bytes.length,
      sha256: sha256(bytes),
      options: Object.freeze({ ...options }),
    }));
    return this;
  }

  assertPath(target) {
    const absolute = path.resolve(target);
    if (!inside(this.root, absolute)) {
      throw generationError(`Generation path escapes project root: ${absolute}`, 'RAWMONGO_GENERATION_PATH_INVALID');
    }
    const relative = relativeUnix(this.root, absolute);
    const first = relative.split('/')[0];
    if (!this.allowedRoots.has(first)) {
      throw generationError(`Generation target root [${first}] is not allowed.`, 'RAWMONGO_GENERATION_PATH_INVALID', {
        target: relative,
        allowedRoots: [...this.allowedRoots],
      });
    }
    return absolute;
  }

  async inspect(options = {}) {
    const operations = [];
    for (const operation of this.operations) {
      await assertNoSymlinkEscape(this.root, operation.target, this.followSymlinks);
      const wantsDiff = options.diff !== false;
      const existing = await inspectFile(operation.target, options.includeContent === true || wantsDiff);
      const after = Buffer.isBuffer(operation.content) || operation.content instanceof Uint8Array
        ? Buffer.from(operation.content).toString(operation.options.encoding || 'utf8')
        : String(operation.content);
      operations.push(Object.freeze({
        type: operation.type,
        target: operation.target,
        relative: relativeUnix(this.root, operation.target),
        action: existing.exists ? 'replace' : 'create',
        bytes: operation.bytes,
        sha256: operation.sha256,
        existing: Object.freeze({
          exists: existing.exists,
          type: existing.type,
          bytes: existing.bytes,
          mode: existing.mode,
          sha256: existing.sha256,
        }),
        diff: wantsDiff ? renderSimpleDiff(existing.content || '', after, relativeUnix(this.root, operation.target), options.maxDiffLines) : '',
        content: options.includeContent === true ? after : undefined,
      }));
    }
    return Object.freeze({
      ok: true,
      dryRun: true,
      name: this.name,
      root: this.root,
      metadata: this.metadata,
      count: operations.length,
      operations: Object.freeze(operations),
    });
  }

  async execute(options = {}) {
    if (options.dryRun === true) return await this.inspect(options);
    const id = transactionId();
    const transactionRoot = path.join(this.storage, id);
    const journalPath = path.join(this.storage, `${id}.json`);
    const journal = {
      schemaVersion: 1,
      id,
      name: this.name,
      root: this.root,
      status: 'preparing',
      createdAt: new Date().toISOString(),
      metadata: { ...this.metadata },
      operations: [],
    };

    // Complete every target preflight before creating journals or backups. A
    // conflict therefore leaves even the generation storage directory untouched.
    const preflight = [];
    for (const operation of this.operations) {
      await assertNoSymlinkEscape(this.root, operation.target, this.followSymlinks);
      const existing = await inspectFile(operation.target, false);
      const overwrite = operation.options.force === true || operation.options.overwrite === true;
      if (existing.exists && existing.type !== 'file') {
        throw generationError(`Generation target is not a regular file: ${relativeUnix(this.root, operation.target)}`, 'RAWMONGO_GENERATION_TARGET_INVALID');
      }
      if (existing.exists && !overwrite) {
        const error = generationError(`File already exists: ${relativeUnix(this.root, operation.target)}`, 'RAWMONGO_GENERATION_EXISTS', {
          target: operation.target,
        });
        error.cause = Object.assign(new Error('EEXIST'), { code: 'EEXIST' });
        throw error;
      }
      preflight.push(existing);
    }

    await mkdir(this.storage, { recursive: true, mode: 0o700 });
    try {
      for (let index = 0; index < this.operations.length; index++) {
        const operation = this.operations[index];
        const current = await inspectFile(operation.target, false);
        assertUnchangedTarget(operation.target, preflight[index], current, this.root);
        journal.operations.push({
          type: operation.type,
          target: operation.target,
          relative: relativeUnix(this.root, operation.target),
          applied: false,
          existing: await backupFile(operation.target, transactionRoot, this.root),
        });
      }
    } catch (error) {
      await rm(transactionRoot, { recursive: true, force: true }).catch(() => {});
      throw error;
    }

    journal.status = 'applying';
    await writeJournal(journalPath, journal, this.fsync);

    try {
      for (let index = 0; index < this.operations.length; index++) {
        const operation = this.operations[index];

        // Refuse to overwrite a target changed after its backup was captured.
        // This protects concurrent generators and editor writes even with --force.
        const current = await inspectFile(operation.target, false);
        assertUnchangedTarget(operation.target, journal.operations[index].existing, current, this.root);

        // Mark the operation rollback-eligible before the first filesystem
        // mutation. This also covers failures that occur after rename(), such
        // as a directory fsync failure.
        journal.operations[index].applied = true;
        await writeJournal(journalPath, journal, this.fsync);
        await atomicWrite(operation.target, operation.content, {
          mode: operation.options.mode ?? 0o644,
          encoding: operation.options.encoding || 'utf8',
          fsync: operation.options.fsync ?? this.fsync,
        });
        journal.operations[index].sha256 = operation.sha256;
        journal.operations[index].bytes = operation.bytes;
        await writeJournal(journalPath, journal, this.fsync);
      }
      journal.status = 'committed';
      journal.committedAt = new Date().toISOString();
      await writeJournal(journalPath, journal, this.fsync);
      return Object.freeze({
        ok: true,
        dryRun: false,
        name: this.name,
        root: this.root,
        count: this.operations.length,
        transactionId: id,
        operations: Object.freeze(journal.operations.map((entry) => Object.freeze({ ...entry }))),
        journal: Object.freeze({ ...journal }),
      });
    } catch (cause) {
      journal.status = 'failed';
      journal.error = { name: cause?.name || 'Error', code: cause?.code || null, message: cause?.message || String(cause) };
      await rollbackJournal(journal, this.fsync);
      await writeJournal(journalPath, journal, this.fsync).catch(() => {});
      const error = generationError(`RawMongo generation transaction rolled back: ${cause?.message || cause}`, 'RAWMONGO_GENERATION_ROLLED_BACK', {
        transactionId: id,
        journalPath,
      });
      error.cause = cause;
      throw error;
    }
  }
}

async function inspectFile(target, includeContent) {
  try {
    const info = await stat(target);
    if (!info.isFile()) return { exists: true, type: info.isDirectory() ? 'directory' : 'other', bytes: info.size, mode: info.mode & 0o777, sha256: null };
    const bytes = await readFile(target);
    return {
      exists: true,
      type: 'file',
      bytes: bytes.length,
      mode: info.mode & 0o777,
      sha256: sha256(bytes),
      content: includeContent ? bytes.toString('utf8') : undefined,
    };
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false, type: 'missing', bytes: 0, mode: null, sha256: null };
    throw error;
  }
}

async function assertNoSymlinkEscape(root, target, followSymlinks) {
  if (followSymlinks) return;
  let cursor = path.resolve(target);
  while (inside(root, cursor)) {
    try {
      const info = await lstat(cursor);
      if (info.isSymbolicLink()) {
        const resolved = await realpath(cursor);
        if (!inside(root, resolved)) {
          throw generationError(`Generation path traverses a symlink outside the project root: ${cursor}`, 'RAWMONGO_GENERATION_SYMLINK_ESCAPE', {
            symlink: cursor,
            resolved,
          });
        }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    if (cursor === path.resolve(root)) break;
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
}


function assertUnchangedTarget(target, expected, current, root) {
  const sameExistence = expected?.exists === current?.exists;
  const same = sameExistence && (expected?.exists !== true
    || (expected?.type === current?.type && expected?.sha256 === current?.sha256));
  if (same) return true;
  throw generationError(
    `Generation target changed while the transaction was being prepared: ${relativeUnix(root, target)}`,
    'RAWMONGO_GENERATION_TARGET_CHANGED',
    {
      target,
      expected: { exists: expected?.exists === true, type: expected?.type || null, sha256: expected?.sha256 || null },
      current: { exists: current?.exists === true, type: current?.type || null, sha256: current?.sha256 || null },
    },
  );
}

async function backupFile(target, transactionRoot, root) {
  const existing = await inspectFile(target, false);
  if (!existing.exists) return { exists: false };
  if (existing.type !== 'file') {
    throw generationError(`Generation target is not a regular file: ${relativeUnix(root, target)}`, 'RAWMONGO_GENERATION_TARGET_INVALID');
  }
  const backup = path.join(transactionRoot, relativeUnix(root, target));
  await mkdir(path.dirname(backup), { recursive: true, mode: 0o700 });
  await writeFile(backup, await readFile(target), { mode: 0o600 });
  return { ...existing, backup };
}

async function atomicWrite(target, content, options = {}) {
  const directory = path.dirname(target);
  await mkdir(directory, { recursive: true, mode: 0o755 });
  const nonce = `${process.pid}.${Date.now()}.${randomBytes(6).toString('hex')}`;
  const temporary = path.join(directory, `.${path.basename(target)}.${nonce}.tmp`);
  const displaced = path.join(directory, `.${path.basename(target)}.${nonce}.old`);
  let handle = null;
  let movedExisting = false;
  try {
    handle = await open(temporary, 'wx', options.mode ?? 0o644);
    await handle.writeFile(content, options.encoding ? { encoding: options.encoding } : undefined);
    if (options.fsync !== false) await handle.sync();
    await handle.close();
    handle = null;

    try {
      await rename(temporary, target);
    } catch (error) {
      if (!['EEXIST', 'EPERM', 'ENOTEMPTY'].includes(error?.code)) throw error;
      try {
        await rename(target, displaced);
        movedExisting = true;
      } catch (moveError) {
        if (moveError?.code !== 'ENOENT') throw moveError;
      }
      try {
        await rename(temporary, target);
      } catch (replacementError) {
        if (movedExisting) await rename(displaced, target).catch(() => {});
        throw replacementError;
      }
    }

    await chmod(target, options.mode ?? 0o644).catch(() => {});
    if (movedExisting) await rm(displaced, { force: true });
    if (options.fsync !== false) await syncDirectory(directory);
  } finally {
    await handle?.close?.().catch(() => {});
    await rm(temporary, { force: true }).catch(() => {});
    if (movedExisting) await rm(displaced, { force: true }).catch(() => {});
  }
}

async function writeJournal(file, journal, fsync) {
  await atomicWrite(file, `${JSON.stringify(journal, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
    fsync,
  });
}

async function syncDirectory(directory) {
  let handle = null;
  try {
    handle = await open(directory, 'r');
    await handle.sync();
  } catch (error) {
    if (!['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM'].includes(error?.code)) throw error;
  } finally {
    await handle?.close?.().catch(() => {});
  }
}

function renderSimpleDiff(before, after, relative, maxLines = 400) {
  if (before === after) return '';
  const previous = String(before).split('\n');
  const next = String(after).split('\n');
  const limit = Math.max(20, Number(maxLines) || 400);
  const output = [`--- a/${relative}`, `+++ b/${relative}`];
  const count = Math.max(previous.length, next.length);
  for (let index = 0; index < count && output.length < limit; index++) {
    const left = previous[index];
    const right = next[index];
    if (left === right) continue;
    if (left !== undefined) output.push(`-${left}`);
    if (right !== undefined && output.length < limit) output.push(`+${right}`);
  }
  if (output.length >= limit) output.push('... diff truncated ...');
  return `${output.join('\n')}\n`;
}

async function rollbackJournal(journal, fsync) {
  for (const operation of [...journal.operations].reverse()) {
    if (!operation.applied) continue;
    if (operation.existing?.backup) {
      await atomicWrite(operation.target, await readFile(operation.existing.backup), {
        mode: operation.existing.mode ?? 0o644,
        fsync,
      });
    } else {
      await rm(operation.target, { recursive: true, force: true });
    }
    operation.rolledBack = true;
  }
  journal.status = 'rolled-back';
  journal.rolledBackAt = new Date().toISOString();
}

export default GenerationCoordinator;
