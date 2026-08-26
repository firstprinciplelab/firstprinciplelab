import { createHash, randomBytes } from 'node:crypto';
import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const OVERLAY_ROOT = path.join(PACKAGE_ROOT, 'overlay');
export const DEFAULT_BASELINE = path.join(PACKAGE_ROOT, 'release/baseline.json');
export const DEFAULT_COMPATIBILITY = path.join(PACKAGE_ROOT, 'release/compatibility-baseline.json');
export const METADATA_NAME = '.rawnode-console-v2';
export const MANIFEST_SCHEMA = 1;

export class CliError extends Error {
  constructor(message, { code = 'CLI_ERROR', exitCode = 2 } = {}) {
    super(message);
    this.name = 'CliError';
    this.code = code;
    this.exitCode = exitCode;
  }
}

export function parseCli(argv, {
  booleans = [],
  values = [],
  aliases = {},
} = {}) {
  const booleanSet = new Set(booleans);
  const valueSet = new Set(values);
  const options = {};
  const positionals = [];

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--') {
      positionals.push(...argv.slice(index + 1));
      break;
    }
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }

    const equals = token.indexOf('=');
    const rawName = token.slice(2, equals === -1 ? undefined : equals);
    const name = aliases[rawName] || rawName;
    if (booleanSet.has(name)) {
      if (equals !== -1) {
        const value = token.slice(equals + 1).toLowerCase();
        if (!['true', 'false'].includes(value)) {
          throw new CliError(`--${rawName} accepts only true or false.`);
        }
        options[name] = value === 'true';
      } else {
        options[name] = true;
      }
      continue;
    }
    if (valueSet.has(name)) {
      const value = equals === -1 ? argv[++index] : token.slice(equals + 1);
      if (value === undefined || value === '') {
        throw new CliError(`--${rawName} requires a value.`);
      }
      options[name] = value;
      continue;
    }
    throw new CliError(`Unknown option: --${rawName}`);
  }

  return { options, positionals };
}

export function normalizeRelative(input) {
  const value = String(input || '').replaceAll('\\', '/');
  if (!value || value.includes('\0') || path.posix.isAbsolute(value)) {
    throw new CliError(`Unsafe relative path: ${JSON.stringify(input)}`, {
      code: 'UNSAFE_PATH',
    });
  }
  const normalized = path.posix.normalize(value);
  if (normalized === '..' || normalized.startsWith('../') || normalized === '.') {
    throw new CliError(`Path escapes the target root: ${JSON.stringify(input)}`, {
      code: 'UNSAFE_PATH',
    });
  }
  return normalized;
}

export function assertContained(root, candidate, label = 'path') {
  const relative = path.relative(root, candidate);
  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    return candidate;
  }
  throw new CliError(`${label} escapes the target root: ${candidate}`, {
    code: 'UNSAFE_PATH',
  });
}

export function containedPath(root, relative) {
  const normalized = normalizeRelative(relative);
  return assertContained(root, path.resolve(root, ...normalized.split('/')));
}

export async function canonicalDirectory(input, label = 'target') {
  if (!input) throw new CliError(`--${label} is required.`);
  const resolved = path.resolve(input);
  let info;
  try {
    info = await lstat(resolved);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new CliError(`${label} directory does not exist: ${resolved}`);
    }
    throw error;
  }
  if (info.isSymbolicLink()) {
    throw new CliError(`${label} must not be a symbolic link: ${resolved}`, {
      code: 'UNSAFE_PATH',
    });
  }
  if (!info.isDirectory()) {
    throw new CliError(`${label} is not a directory: ${resolved}`);
  }
  return realpath(resolved);
}

export async function assertNoSymlinkComponents(root, candidate, {
  allowMissing = true,
  allowRoot = true,
} = {}) {
  assertContained(root, candidate);
  const relative = path.relative(root, candidate);
  if (!relative && allowRoot) return;

  let cursor = root;
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, segment);
    try {
      const info = await lstat(cursor);
      if (info.isSymbolicLink()) {
        throw new CliError(`Refusing symbolic-link path component: ${cursor}`, {
          code: 'UNSAFE_PATH',
        });
      }
    } catch (error) {
      if (error?.code === 'ENOENT' && allowMissing) return;
      throw error;
    }
  }
}

export async function ensureSafeDirectory(root, directory, mode = 0o755) {
  assertContained(root, directory);
  const relative = path.relative(root, directory);
  let cursor = root;
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, segment);
    try {
      const info = await lstat(cursor);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new CliError(`Unsafe directory component: ${cursor}`, {
          code: 'UNSAFE_PATH',
        });
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      await mkdir(cursor, { mode });
    }
  }
}

export async function listRegularFiles(root) {
  const output = [];

  async function visit(directory, prefix = '') {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      const absolute = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        throw new CliError(`Overlay contains a symbolic link: ${relative}`, {
          code: 'UNSAFE_OVERLAY',
        });
      }
      if (entry.isDirectory()) {
        await visit(absolute, relative);
      } else if (entry.isFile()) {
        output.push(normalizeRelative(relative));
      } else {
        throw new CliError(`Overlay contains a non-regular entry: ${relative}`, {
          code: 'UNSAFE_OVERLAY',
        });
      }
    }
  }

  await visit(root);
  return output;
}

export function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export async function readFileState(file) {
  let info;
  try {
    info = await lstat(file);
  } catch (error) {
    if (error?.code === 'ENOENT') return { exists: false };
    throw error;
  }
  if (info.isSymbolicLink()) {
    throw new CliError(`Refusing symbolic-link destination: ${file}`, {
      code: 'UNSAFE_PATH',
    });
  }
  if (!info.isFile()) {
    throw new CliError(`Destination is not a regular file: ${file}`, {
      code: 'UNSAFE_PATH',
    });
  }
  const data = await readFile(file);
  return {
    exists: true,
    sha256: sha256(data),
    size: data.length,
    mode: info.mode & 0o777,
  };
}

export function desiredMode(relative, sourceMode = 0o644) {
  if (normalizeRelative(relative) === 'raw') return 0o755;
  return sourceMode & 0o111 ? 0o755 : 0o644;
}

export function modeString(mode) {
  return `0${Number(mode || 0).toString(8).padStart(3, '0')}`;
}

export function sameFileState(left, right, { includeMode = true } = {}) {
  if (Boolean(left?.exists) !== Boolean(right?.exists)) return false;
  if (!left?.exists) return true;
  if (left.sha256 !== right.sha256 || left.size !== right.size) return false;
  return !includeMode || left.mode === right.mode;
}

async function syncDirectory(directory) {
  let handle;
  try {
    handle = await open(directory, 'r');
    await handle.sync();
  } catch {
    // Directory fsync is not supported on every platform.
  } finally {
    await handle?.close().catch(() => {});
  }
}

export async function atomicWriteFile(root, destination, data, { mode = 0o644 } = {}) {
  assertContained(root, destination);
  await assertNoSymlinkComponents(root, destination);
  const parent = path.dirname(destination);
  await ensureSafeDirectory(root, parent);

  const token = randomBytes(8).toString('hex');
  const temporary = path.join(parent, `.${path.basename(destination)}.${process.pid}.${token}.tmp`);
  assertContained(root, temporary);

  let handle;
  try {
    handle = await open(temporary, 'wx', mode);
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    handle = null;
    await chmod(temporary, mode);
    await rename(temporary, destination);
    await syncDirectory(parent);
  } catch (error) {
    await handle?.close().catch(() => {});
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

export async function atomicWriteJson(root, destination, value, mode = 0o600) {
  const data = Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await atomicWriteFile(root, destination, data, { mode });
}

export async function verifiedCopy(root, source, destination, {
  mode = 0o600,
  expectedSha256 = null,
} = {}) {
  assertContained(root, destination);
  const data = await readFile(source);
  const digest = sha256(data);
  if (expectedSha256 && digest !== expectedSha256) {
    throw new CliError(`Source checksum changed before copy: ${source}`, {
      code: 'SOURCE_CHANGED',
    });
  }
  await atomicWriteFile(root, destination, data, { mode });
  const written = await readFileState(destination);
  if (written.sha256 !== digest || written.mode !== mode) {
    throw new CliError(`Atomic copy verification failed: ${destination}`, {
      code: 'VERIFY_FAILED',
      exitCode: 1,
    });
  }
  return written;
}

export async function directVerifiedBackup(source, destination, {
  mode,
  expectedSha256,
  containmentRoot,
} = {}) {
  assertContained(containmentRoot, destination);
  const data = await readFile(source);
  if (sha256(data) !== expectedSha256) {
    throw new CliError(`Source changed before backup: ${source}`, {
      code: 'SOURCE_CHANGED',
      exitCode: 1,
    });
  }
  await atomicWriteFile(containmentRoot, destination, data, { mode });
  const state = await readFileState(destination);
  if (state.sha256 !== expectedSha256 || state.mode !== mode) {
    throw new CliError(`Backup verification failed: ${destination}`, {
      code: 'BACKUP_FAILED',
      exitCode: 1,
    });
  }
  return state;
}

export async function loadJson(file, label = 'JSON file') {
  let data;
  try {
    data = await readFile(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') throw new CliError(`${label} not found: ${file}`);
    throw error;
  }
  try {
    return JSON.parse(data);
  } catch (error) {
    throw new CliError(`${label} is not valid JSON: ${file} (${error.message})`);
  }
}

export async function acquireLock(targetRoot, operation) {
  const metadataRoot = containedPath(targetRoot, METADATA_NAME);
  await ensureSafeDirectory(targetRoot, metadataRoot, 0o700);
  const lockPath = containedPath(targetRoot, `${METADATA_NAME}/operation.lock`);
  let handle;
  try {
    handle = await open(lockPath, 'wx', 0o600);
  } catch (error) {
    if (error?.code === 'EEXIST') {
      throw new CliError(`Another install or rollback is active: ${lockPath}`, {
        code: 'LOCKED',
      });
    }
    throw error;
  }
  await handle.writeFile(`${JSON.stringify({
    operation,
    pid: process.pid,
    startedAt: new Date().toISOString(),
  })}\n`);
  await handle.sync();

  return async () => {
    await handle.close().catch(() => {});
    await rm(lockPath, { force: true }).catch(() => {});
  };
}

export function installId(prefix = 'install') {
  const timestamp = new Date().toISOString().replaceAll(/[-:.TZ]/g, '');
  return `${prefix}-${timestamp}-${randomBytes(4).toString('hex')}`;
}

export function metadataPaths(targetRoot, id = null) {
  const metadataRoot = containedPath(targetRoot, METADATA_NAME);
  const installsRoot = containedPath(targetRoot, `${METADATA_NAME}/installs`);
  const installRoot = id
    ? containedPath(targetRoot, `${METADATA_NAME}/installs/${normalizeRelative(id)}`)
    : null;
  return {
    metadataRoot,
    installsRoot,
    installRoot,
    manifest: installRoot ? path.join(installRoot, 'manifest.json') : null,
    backups: installRoot ? path.join(installRoot, 'backups') : null,
    state: containedPath(targetRoot, `${METADATA_NAME}/state.json`),
  };
}

export async function readActiveState(targetRoot) {
  const { state } = metadataPaths(targetRoot);
  try {
    await assertNoSymlinkComponents(targetRoot, state);
    const value = await loadJson(state, 'install state');
    return value;
  } catch (error) {
    if (error?.code === 'ENOENT' || /not found/.test(error?.message || '')) return null;
    throw error;
  }
}

export async function resolveManifestPath(targetRoot, requested = null) {
  const { metadataRoot, state } = metadataPaths(targetRoot);
  let candidate;

  if (requested) {
    candidate = path.resolve(requested);
  } else {
    const active = await readActiveState(targetRoot);
    if (!active?.activeManifest) {
      throw new CliError(`No active Console v2 install is recorded in ${state}.`);
    }
    candidate = containedPath(metadataRoot, active.activeManifest);
  }

  assertContained(metadataRoot, candidate, 'manifest');
  await assertNoSymlinkComponents(metadataRoot, candidate, { allowRoot: false });
  return candidate;
}

export function relativeToMetadata(targetRoot, absolute) {
  const { metadataRoot } = metadataPaths(targetRoot);
  assertContained(metadataRoot, absolute);
  return normalizeRelative(path.relative(metadataRoot, absolute).split(path.sep).join('/'));
}

export function outputResult(payload, { json = false } = {}) {
  if (json) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }
  if (payload.message) process.stdout.write(`${payload.message}\n`);
  for (const line of payload.lines || []) process.stdout.write(`${line}\n`);
}

export function reportFailure(error, { json = false } = {}) {
  const payload = {
    ok: false,
    error: {
      code: error?.code || 'UNEXPECTED_ERROR',
      message: error?.message || String(error),
    },
  };
  if (json) {
    process.stderr.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    process.stderr.write(`Error [${payload.error.code}]: ${payload.error.message}\n`);
  }
  process.exitCode = Number.isInteger(error?.exitCode) ? error.exitCode : 1;
}
