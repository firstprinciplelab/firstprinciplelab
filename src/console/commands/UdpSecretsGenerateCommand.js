'use strict';

// src/console/commands/UdpSecretsGenerateCommand.js
// Zero-dependency, compatibility-safe secret bootstrap for RawNode UDP.

import { Command } from '../Command.js';
import { createHash, randomBytes } from 'node:crypto';
import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  stat,
  unlink,
} from 'node:fs/promises';
import path from 'node:path';

const COMMAND = 'udp:secrets:generate';
const ALIASES = Object.freeze(['udp:key:generate', 'udp:keys:generate']);
const PLACEHOLDER_RE = /^(?:change[-_ ]?me|replace[-_ ]?me|changeme|default|secret|password|test|development|dev[-_ ]?secret)(?:[-_ ].*)?$/i;
const APP_KEY_REFERENCE_RE = /^\$(?:\{)?(?:APP_KEY|RAWNODE_APP_KEY)(?:\})?$/;
const ENV_NAME_RE = /^[A-Z_][A-Z0-9_]*$/;
const LOCK_STALE_MS = 5 * 60 * 1000;
const TARGETS = Object.freeze({
  APP_KEY: Object.freeze({ bytes: 48 }),
  UDP_HANDSHAKE_SECRET: Object.freeze({ bytes: 32 }),
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeFlagName(value) {
  return String(value || '').trim().replace(/^--/, '').replace(/_/g, '-').toLowerCase();
}

function parseCli(inputArgs = []) {
  const values = Object.create(null);
  values._ = [];

  for (let index = 1; index < inputArgs.length; index++) {
    const token = String(inputArgs[index]);
    if (!token.startsWith('--')) {
      values._.push(token);
      continue;
    }

    const equal = token.indexOf('=');
    if (equal !== -1) {
      values[normalizeFlagName(token.slice(0, equal))] = token.slice(equal + 1);
      continue;
    }

    const name = normalizeFlagName(token);
    if (name.startsWith('no-')) {
      values[name.slice(3)] = false;
      continue;
    }

    const next = inputArgs[index + 1];
    if (next !== undefined && !String(next).startsWith('--')) {
      values[name] = String(next);
      index++;
    } else {
      values[name] = true;
    }
  }

  return values;
}

function readOption(options, ...names) {
  for (const name of names) {
    const normalized = normalizeFlagName(name);
    if (Object.prototype.hasOwnProperty.call(options, normalized)) return options[normalized];
    if (Object.prototype.hasOwnProperty.call(options, name)) return options[name];
  }
  return undefined;
}

function boolOption(options, names, fallback = false) {
  const value = readOption(options, ...names);
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === false) return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled'].includes(normalized)) return false;
  return fallback;
}

function stringOption(options, names, fallback = undefined) {
  const value = readOption(options, ...names);
  if (value === undefined || value === null || value === true || value === false) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function asyncRandomBytes(size) {
  return new Promise((resolve, reject) => {
    randomBytes(size, (error, buffer) => error ? reject(error) : resolve(buffer));
  });
}

async function generateSecret(size) {
  return (await asyncRandomBytes(size)).toString('base64url');
}

function fingerprint(value) {
  return `sha256:${createHash('sha256').update(String(value)).digest('hex').slice(0, 16)}`;
}

function stripOuterQuotes(value) {
  const input = String(value ?? '').trim();
  if (input.length < 2) return input;
  const first = input[0];
  const last = input[input.length - 1];
  return (first === last && (first === '"' || first === "'")) ? input.slice(1, -1) : input;
}

function splitValueAndComment(raw) {
  const input = String(raw ?? '');
  let quote = null;
  let escaped = false;

  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === '\\' && quote === '"') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '#' && (index === 0 || /\s/.test(input[index - 1]))) {
      return {
        value: input.slice(0, index).trimEnd(),
        comment: input.slice(index).trimEnd(),
      };
    }
  }

  return { value: input.trimEnd(), comment: '' };
}

function parseAssignments(source) {
  const assignments = new Map();
  const lines = String(source).split(/\r?\n/);

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const match = /^(\s*(?:export\s+)?)([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(.*)$/.exec(line);
    if (!match) continue;
    const key = match[2];
    const parsed = splitValueAndComment(match[4]);
    const entry = {
      line: index,
      key,
      prefix: `${match[1]}${key}${match[3]}`,
      rawValue: parsed.value,
      value: stripOuterQuotes(parsed.value),
      comment: parsed.comment,
    };
    const current = assignments.get(key) || [];
    current.push(entry);
    assignments.set(key, current);
  }

  return { assignments, lines };
}

function replaceableValue(key, value) {
  const normalized = stripOuterQuotes(value);
  if (!normalized) return true;
  if (PLACEHOLDER_RE.test(normalized)) return true;
  if (key === 'UDP_HANDSHAKE_SECRET' && APP_KEY_REFERENCE_RE.test(normalized)) return true;
  return false;
}

function selectedKeys(options) {
  const appOnly = boolOption(options, ['app-only'], false);
  const udpOnly = boolOption(options, ['udp-only'], false);
  if (appOnly && udpOnly) throw commandError('UDP_KEYS_SELECTION_INVALID', '--app-only and --udp-only cannot be used together.');
  if (appOnly) return ['APP_KEY'];
  if (udpOnly) return ['UDP_HANDSHAKE_SECRET'];
  return Object.keys(TARGETS);
}

function patchEnvironment(source, generated, options = {}) {
  const eol = String(source).includes('\r\n') ? '\r\n' : '\n';
  const hadTrailingNewline = /(?:\r\n|\n)$/.test(String(source));
  const { assignments, lines } = parseAssignments(source);
  if (hadTrailingNewline && lines[lines.length - 1] === '') lines.pop();
  const force = options.force === true;
  const selected = new Set(options.selected || Object.keys(TARGETS));
  const changed = [];
  const preserved = [];
  const appended = [];

  for (const key of selected) {
    if (!ENV_NAME_RE.test(key) || !TARGETS[key]) throw commandError('UDP_KEYS_TARGET_INVALID', `Unsupported environment key: ${key}`);
    const entries = assignments.get(key) || [];

    if (entries.length > 1 && !force) {
      throw commandError(
        'UDP_KEYS_DUPLICATE_ENV',
        `${key} is defined ${entries.length} times. Resolve the duplicate definitions or re-run with --force to replace every occurrence.`,
        { key, lines: entries.map((entry) => entry.line + 1) },
      );
    }

    if (entries.length === 0) {
      appended.push(key);
      changed.push(key);
      continue;
    }

    const shouldReplace = force || entries.every((entry) => replaceableValue(key, entry.value));
    if (!shouldReplace) {
      preserved.push(key);
      continue;
    }

    for (const entry of entries) {
      lines[entry.line] = `${entry.prefix}${generated[key]}${entry.comment ? ` ${entry.comment}` : ''}`;
    }
    changed.push(key);
  }

  if (appended.length) {
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    if (lines.length) lines.push('');
    lines.push('# Generated by RawNode udp:secrets:generate');
    for (const key of appended) lines.push(`${key}=${generated[key]}`);
  }

  let output = lines.join(eol);
  if (hadTrailingNewline || appended.length) output += eol;
  return { source: output, changed, preserved, appended };
}

async function inspectEnvironmentFile(filePath, { create = false, followSymlink = false, dryRun = false } = {}) {
  let info;
  try {
    info = await lstat(filePath);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    if (!create && !dryRun) {
      throw commandError('UDP_KEYS_ENV_MISSING', `Environment file does not exist: ${filePath}. Re-run with --create to create it.`);
    }
    return { path: filePath, source: '', mode: 0o600, exists: false };
  }

  let resolvedPath = filePath;
  if (info.isSymbolicLink()) {
    if (!followSymlink) {
      throw commandError(
        'UDP_KEYS_ENV_SYMLINK',
        `Refusing to replace symbolic link ${filePath}. Re-run with --follow-symlink to update its resolved target explicitly.`,
      );
    }
    resolvedPath = await realpath(filePath);
    info = await stat(resolvedPath);
  }

  if (!info.isFile()) throw commandError('UDP_KEYS_ENV_NOT_FILE', `Environment path is not a regular file: ${resolvedPath}`);
  return {
    path: resolvedPath,
    source: await readFile(resolvedPath, 'utf8'),
    mode: info.mode & 0o777,
    exists: true,
  };
}

async function acquireLock(filePath) {
  const lockPath = `${filePath}.rawnode.lock`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(lockPath, 'wx', 0o600);
      await handle.writeFile(`${JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString(), command: COMMAND })}\n`, 'utf8');
      await handle.sync();
      return { handle, lockPath };
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const lockInfo = await stat(lockPath).catch(() => null);
      if (attempt === 0 && lockInfo && Date.now() - lockInfo.mtimeMs > LOCK_STALE_MS) {
        await unlink(lockPath).catch(() => {});
        continue;
      }
      throw commandError('UDP_KEYS_ENV_LOCKED', `Environment file is locked by another key-generation process: ${lockPath}`);
    }
  }

  throw commandError('UDP_KEYS_ENV_LOCKED', `Could not acquire environment lock for ${filePath}`);
}

async function fsyncDirectory(directory) {
  let handle;
  try {
    handle = await open(directory, 'r');
    await handle.sync();
  } catch {
    // Directory fsync is not supported consistently across all platforms.
  } finally {
    await handle?.close?.().catch(() => {});
  }
}

async function atomicWriteEnvironment(filePath, original, next) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const lock = await acquireLock(filePath);
  const suffix = (await asyncRandomBytes(8)).toString('hex');
  const temporary = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.${suffix}.tmp`);
  let temporaryHandle = null;

  try {
    let current = '';
    try {
      current = await readFile(filePath, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }

    if (current !== original) {
      throw commandError('UDP_KEYS_ENV_CHANGED', `Environment file changed while keys were being generated: ${filePath}`);
    }

    temporaryHandle = await open(temporary, 'wx', 0o600);
    await temporaryHandle.writeFile(next, 'utf8');
    await temporaryHandle.sync();
    await temporaryHandle.close();
    temporaryHandle = null;
    await chmod(temporary, 0o600).catch(() => {});
    await rename(temporary, filePath);
    await chmod(filePath, 0o600).catch(() => {});
    await fsyncDirectory(path.dirname(filePath));
  } finally {
    await temporaryHandle?.close?.().catch(() => {});
    await unlink(temporary).catch(() => {});
    await lock.handle.close().catch(() => {});
    await unlink(lock.lockPath).catch(() => {});
  }
}

function commandError(code, message, details = null) {
  const error = new Error(message);
  error.name = 'UdpSecretsGenerateError';
  error.code = code;
  error.details = details;
  return error;
}

function safeDispatch(app, eventName, payload) {
  let events = null;
  try { events = app?.resolve?.('events') || null; } catch {}
  if (!events) return;
  try {
    const result = typeof events.dispatch === 'function'
      ? events.dispatch(eventName, payload)
      : typeof events.emit === 'function'
        ? events.emit(eventName, payload)
        : undefined;
    if (result && typeof result.then === 'function') result.catch(() => {});
  } catch {}
}

function writeLine(output, value) {
  const text = String(value);
  if (output && typeof output.write === 'function') output.write(`${text}\n`);
  else if (output && typeof output.log === 'function') output.log(text);
  else console.log(text);
}

export class UdpSecretsGenerateCommand extends Command {
  signature = 'udp:secrets:generate {--file=} {--force} {--show} {--dry-run} {--create} {--app-only} {--udp-only}';
  description = 'Generate independent APP_KEY and UDP handshake secrets and safely persist them to an environment file.';
  aliases = [...ALIASES];

  parse(inputArgs = []) {
    const name = String(inputArgs[0] || '').toLowerCase();
    this.args = parseCli(inputArgs);
    this.flags = this.args;
    return name === COMMAND || ALIASES.includes(name);
  }

  async handle(injectedOptions = undefined, output = null) {
    const options = isPlainObject(injectedOptions)
      ? { ...this.args, ...injectedOptions }
      : this.args;

    const fileOption = stringOption(options, ['file'], '.env');
    const filePath = path.resolve(process.cwd(), fileOption);
    const force = boolOption(options, ['force'], false);
    const show = boolOption(options, ['show', 'reveal'], false);
    const dryRun = boolOption(options, ['dry-run', 'dryRun'], false);
    const create = boolOption(options, ['create'], false);
    const followSymlink = boolOption(options, ['follow-symlink', 'followSymlink'], false);
    const confirmProduction = boolOption(options, ['confirm-production-rotation', 'confirmProductionRotation'], false);
    const selected = selectedKeys(options);
    const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();

    if (force && environment === 'production' && !confirmProduction) {
      throw commandError(
        'UDP_KEYS_PRODUCTION_CONFIRMATION_REQUIRED',
        'Production key rotation requires --confirm-production-rotation in addition to --force.',
      );
    }

    const file = await inspectEnvironmentFile(filePath, { create, followSymlink, dryRun });
    const generated = Object.create(null);
    for (const key of selected) generated[key] = await generateSecret(TARGETS[key].bytes);

    const patched = patchEnvironment(file.source, generated, { force, selected });
    const changedSecrets = Object.fromEntries(patched.changed.map((key) => [key, generated[key]]));

    if (!dryRun && patched.changed.length) {
      await atomicWriteEnvironment(file.path, file.source, patched.source);
    }

    const result = {
      ok: true,
      command: COMMAND,
      path: file.path,
      environment,
      dryRun,
      written: !dryRun && patched.changed.length > 0,
      forced: force,
      generated: [...patched.changed],
      appended: [...patched.appended],
      preserved: [...patched.preserved],
      fingerprints: Object.fromEntries(patched.changed.map((key) => [key, fingerprint(generated[key])])),
      restartRequired: !dryRun && patched.changed.length > 0,
      permissions: !dryRun && patched.changed.length > 0 ? '0600' : null,
    };

    if (show) result.secrets = changedSecrets;

    safeDispatch(this.app, 'internal:udp:secrets-generated', {
      path: result.path,
      environment: result.environment,
      dryRun: result.dryRun,
      written: result.written,
      forced: result.forced,
      generated: result.generated,
      preserved: result.preserved,
      fingerprints: result.fingerprints,
    });

    if (!this._quiet && !this._jsonMode) {
      if (patched.changed.length) {
        writeLine(output, `${dryRun ? 'Generated (dry run)' : 'Updated'}: ${patched.changed.join(', ')}`);
        writeLine(output, `Environment file: ${file.path}`);
        for (const key of patched.changed) writeLine(output, `${key} fingerprint: ${result.fingerprints[key]}`);
        if (show) {
          writeLine(output, '');
          for (const key of patched.changed) writeLine(output, `${key}=${generated[key]}`);
        }
        if (!dryRun) writeLine(output, 'Restart the application so configuration modules reload the new values.');
        if (force && patched.changed.includes('APP_KEY')) {
          writeLine(output, 'Warning: APP_KEY rotation can invalidate sessions, tokens, and data encrypted with the previous key.');
        }
      } else {
        writeLine(output, 'No secrets changed. Existing values are non-placeholder secrets; use --force only when intentional rotation is required.');
      }
    }

    return result;
  }
}

export default UdpSecretsGenerateCommand;
