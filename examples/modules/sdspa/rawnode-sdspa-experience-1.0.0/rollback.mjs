#!/usr/bin/env node
'use strict';

import {
  access,
  chmod,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.dirname(fileURLToPath(import.meta.url));
const OVERLAY = JSON.parse(
  await readFile(path.join(PACKAGE_ROOT, 'OVERLAY.json'), 'utf8'),
);
const INSTALLATION_ID = `${OVERLAY.id}-${OVERLAY.version}`;

const args = parseArgs(process.argv.slice(2));
const root = path.resolve(String(args.root || process.cwd()));
const apply = args.apply === true;
const json = args.json === true;
const force = args.force === true;
const keepManifest = args['keep-manifest'] === true;

try {
  await validateRoot(root);

  const installationPath = path.join(
    root,
    '.rawnode',
    'installations',
    `${INSTALLATION_ID}.json`,
  );
  const installation = await readJson(installationPath);

  if (!installation) {
    throw failure(
      `Installation manifest was not found: ${path.relative(root, installationPath)}`,
      'SDSPA_OVERLAY_INSTALLATION_NOT_FOUND',
    );
  }

  validateInstallation(installation);
  const plan = await createRollbackPlan(root, installation, { force });

  if (plan.conflicts.length && !force) {
    print({ status: 'CONFLICT', root, ...plan }, json);
    process.exitCode = 2;
  } else if (!apply) {
    print({ status: 'DRY-RUN', root, ...plan }, json);
  } else {
    const result = await applyRollback(
      root,
      installationPath,
      installation,
      plan,
      { force, keepManifest },
    );
    print({ status: 'ROLLED-BACK', root, ...plan, result }, json);
  }
} catch (error) {
  const output = {
    status: 'ERROR',
    root,
    error: {
      name: error?.name || 'Error',
      code: error?.code || null,
      message: error?.message || String(error),
      stack: args.verbose ? error?.stack || null : undefined,
    },
  };
  print(output, json);
  process.exitCode = 1;
}

async function validateRoot(target) {
  const metadata = await stat(target).catch(() => null);
  if (!metadata?.isDirectory()) {
    throw failure(
      `Rollback root is not a directory: ${target}`,
      'SDSPA_OVERLAY_ROOT_INVALID',
    );
  }
}

function validateInstallation(value) {
  if (
    value?.schemaVersion !== 1
    || value?.id !== OVERLAY.id
    || value?.version !== OVERLAY.version
    || !Array.isArray(value?.changes)
  ) {
    throw failure(
      'Installation manifest does not belong to this overlay version.',
      'SDSPA_OVERLAY_INSTALLATION_INVALID',
    );
  }
}

async function createRollbackPlan(targetRoot, installation, options = {}) {
  const operations = [];
  const conflicts = [];

  for (const change of [...installation.changes].reverse()) {
    const target = safeJoin(targetRoot, change.path);
    const currentSha256 = await digest(target).catch((error) => (
      error.code === 'ENOENT' ? null : Promise.reject(error)
    ));
    const backupPath = change.backup
      ? safeJoin(targetRoot, change.backup)
      : null;
    const backupExists = backupPath ? await exists(backupPath) : false;

    let action;
    let reason;

    if (change.action === 'create' && !change.backup) {
      if (currentSha256 == null) {
        action = 'preserve';
        reason = 'created-file-already-missing';
      } else if (
        currentSha256 === change.installedSha256
        || options.force
      ) {
        action = 'remove';
        reason = currentSha256 === change.installedSha256
          ? 'remove-overlay-created-file'
          : 'force-remove-modified-created-file';
      } else {
        action = 'conflict';
        reason = 'created-file-was-modified-after-installation';
      }
    } else if (!backupExists) {
      action = 'conflict';
      reason = 'required-backup-missing';
    } else if (
      currentSha256 === change.installedSha256
      || options.force
    ) {
      action = 'restore';
      reason = currentSha256 === change.installedSha256
        ? 'restore-original-backup'
        : 'force-restore-over-modified-file';
    } else if (
      currentSha256 === change.originalSha256
      && change.originalSha256 != null
    ) {
      action = 'preserve';
      reason = 'original-content-already-restored';
    } else {
      action = 'conflict';
      reason = currentSha256 == null
        ? 'installed-file-is-missing'
        : 'installed-file-was-modified-after-installation';
    }

    const operation = {
      path: change.path,
      action,
      reason,
      currentSha256,
      installedSha256: change.installedSha256,
      originalSha256: change.originalSha256,
      backup: change.backup || null,
    };
    operations.push(operation);
    if (action === 'conflict') conflicts.push(operation);
  }

  return {
    package: INSTALLATION_ID,
    summary: countActions(operations),
    operations,
    conflicts,
  };
}

async function applyRollback(
  targetRoot,
  installationPath,
  installation,
  plan,
  options = {},
) {
  if (plan.conflicts.length && !options.force) {
    throw failure(
      'Rollback has unresolved conflicts.',
      'SDSPA_OVERLAY_ROLLBACK_CONFLICT',
    );
  }

  const completed = [];

  try {
    for (const operation of plan.operations) {
      if (!['remove', 'restore'].includes(operation.action)) continue;

      const target = safeJoin(targetRoot, operation.path);
      const before = await readFile(target).catch((error) => (
        error.code === 'ENOENT' ? null : Promise.reject(error)
      ));

      if (operation.action === 'remove') {
        await rm(target, { force: true });
        await pruneEmptyDirectories(path.dirname(target), targetRoot);
      } else {
        const backup = safeJoin(targetRoot, operation.backup);
        await atomicWrite(target, await readFile(backup), 0o644);
      }

      completed.push({ operation, target, before });
    }

    await verifyRollback(targetRoot, installation);

    const archivedPath = path.join(
      targetRoot,
      '.rawnode',
      'installations',
      'rolled-back',
      `${INSTALLATION_ID}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
    );

    const record = {
      ...installation,
      rolledBackAt: new Date().toISOString(),
      rollbackCount: Number(installation.rollbackCount || 0) + 1,
      rollback: {
        forced: options.force === true,
        restored: completed.filter((entry) => entry.operation.action === 'restore').length,
        removed: completed.filter((entry) => entry.operation.action === 'remove').length,
      },
    };

    await atomicWrite(archivedPath, `${JSON.stringify(record, null, 2)}\n`, 0o600);

    if (options.keepManifest) {
      await atomicWrite(
        installationPath,
        `${JSON.stringify(record, null, 2)}\n`,
        0o600,
      );
    } else {
      await rm(installationPath, { force: true });
    }

    return {
      archivedManifest: path.relative(targetRoot, archivedPath).split(path.sep).join('/'),
      installationManifestRemoved: options.keepManifest !== true,
      restored: record.rollback.restored,
      removed: record.rollback.removed,
    };
  } catch (error) {
    for (const item of completed.reverse()) {
      try {
        if (item.before == null) {
          await rm(item.target, { force: true });
          await pruneEmptyDirectories(path.dirname(item.target), targetRoot);
        } else {
          await atomicWrite(item.target, item.before, 0o644);
        }
      } catch {}
    }
    throw error;
  }
}

async function verifyRollback(targetRoot, installation) {
  for (const change of installation.changes) {
    const target = safeJoin(targetRoot, change.path);
    const current = await digest(target).catch((error) => (
      error.code === 'ENOENT' ? null : Promise.reject(error)
    ));

    if (change.action === 'create' && !change.backup) {
      if (current != null) {
        throw failure(
          `Rollback verification failed: overlay-created file still exists '${change.path}'.`,
          'SDSPA_OVERLAY_ROLLBACK_VERIFY_FAILED',
        );
      }
      continue;
    }

    if (change.originalSha256 != null && current !== change.originalSha256) {
      throw failure(
        `Rollback verification failed for '${change.path}'.`,
        'SDSPA_OVERLAY_ROLLBACK_VERIFY_FAILED',
      );
    }
  }
}

async function pruneEmptyDirectories(start, boundary) {
  const root = path.resolve(boundary);
  let current = path.resolve(start);

  while (current !== root) {
    const relative = path.relative(root, current);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return;

    try {
      await rm(current, { recursive: false });
    } catch (error) {
      if (error.code === 'ENOTEMPTY' || error.code === 'EEXIST') return;
      if (error.code !== 'ENOENT') return;
    }

    current = path.dirname(current);
  }
}

async function atomicWrite(target, content, mode = 0o644) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', mode);

  try {
    await handle.writeFile(content);
    await handle.sync();
  } finally {
    await handle.close();
  }

  await rename(temporary, target);
  await chmod(target, mode).catch(() => {});
}

async function digest(file) {
  const hash = createHash('sha256');
  hash.update(await readFile(file));
  return hash.digest('hex');
}

function safeJoin(rootPath, relative) {
  const target = path.resolve(rootPath, String(relative));
  const relativePath = path.relative(rootPath, target);
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw failure(
      `Path escapes root: ${relative}`,
      'SDSPA_OVERLAY_PATH_ESCAPE',
    );
  }
  return target;
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function parseArgs(values) {
  const output = Object.create(null);
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    if (!value.startsWith('--')) continue;

    const equal = value.indexOf('=');
    if (equal !== -1) {
      output[value.slice(2, equal)] = value.slice(equal + 1);
      continue;
    }

    const key = value.slice(2);
    const next = values[index + 1];
    if (next != null && !next.startsWith('--')) {
      output[key] = next;
      index += 1;
    } else {
      output[key] = true;
    }
  }
  return output;
}

function countActions(operations) {
  const output = Object.create(null);
  for (const operation of operations) {
    output[operation.action] = (output[operation.action] || 0) + 1;
  }
  return output;
}

function failure(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function print(value, machine) {
  if (machine) {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
    return;
  }

  process.stdout.write(
    `RawNode SDSPA Application Experience ${OVERLAY.version} — ${value.status}\n`,
  );
  process.stdout.write(`Root: ${value.root}\n\n`);

  for (const operation of value.operations || []) {
    process.stdout.write(
      `${String(operation.action).padEnd(9)} ${operation.path} (${operation.reason})\n`,
    );
  }

  if (value.conflicts?.length) {
    process.stdout.write(`\nConflicts: ${value.conflicts.length}\n`);
    for (const item of value.conflicts) {
      process.stdout.write(`- ${item.path}: ${item.reason}\n`);
    }
  }

  if (value.result) {
    process.stdout.write(
      `\nArchived manifest: ${value.result.archivedManifest}\n`
      + `Restored: ${value.result.restored}\n`
      + `Removed: ${value.result.removed}\n`,
    );
  }

  if (value.error) {
    process.stderr.write(
      `\n${value.error.code || value.error.name}: ${value.error.message}\n`,
    );
  }
}
