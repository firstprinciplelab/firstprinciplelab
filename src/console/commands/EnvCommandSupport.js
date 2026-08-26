'use strict';

// src/console/commands/EnvCommandSupport.js

import { EnvFileManager } from '../env/EnvFileManager.js';
import { EnvMigrationManager } from '../env/EnvMigrationManager.js';
import { parseFlags, flagOn, flagValue, safeResolve } from './LiveCommandSupport.js';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);

export function commandFlags(command) {
  const parsed = parseFlags(command?._inputArgs || process.argv.slice(2));
  return Object.assign(Object.create(null), command?.flags || {}, parsed);
}


export function commandPositionals(command, flags = null) {
  const parsed = flags || commandFlags(command);
  const values = Array.isArray(parsed?._) ? [...parsed._] : [];
  if (!values.length) return [];

  const canonical = String(command?.signature || '').trim().split(/\s+/)[0];
  const aliases = Array.isArray(command?.aliases) ? command.aliases.map(String) : [];
  if (values[0] === canonical || aliases.includes(values[0])) values.shift();
  return values;
}

export function envArgument(command, name, flags, index, fallback = undefined) {
  const positional = commandPositionals(command, flags)[index];
  if (positional !== undefined) return positional;

  // The base Command parser intentionally stays simple and does not consume a
  // separated option value (for example: --file .env). Its positional mapping
  // can therefore be shifted. The env suite reparses the original invocation,
  // so an explicit command-specific fallback/flag is authoritative here.
  if (fallback !== undefined) return fallback;

  return command?.argument?.(name);
}

export function boolFlag(flags, name, fallback = false) {
  const value = flags?.[name] ?? flags?.[`--${name}`];
  if (value === true) return true;
  if (value === false) return false;
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

export function numberFlag(flags, name, fallback = undefined) {
  const value = flagValue(flags, name, undefined);
  if (value == null || value === '') return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function envManager(command) {
  return safeResolve(command?.app, 'console.env')
    || safeResolve(command?.app, 'env.console')
    || new EnvFileManager(command?.app || null);
}

export function envMigrationManager(command) {
  return safeResolve(command?.app, 'console.env.migrations')
    || safeResolve(command?.app, 'env.migrations')
    || new EnvMigrationManager(command?.app || null);
}

export function commonEnvOptions(flags = {}) {
  return {
    allowOutside: flagOn(flags, 'allow-outside'),
    allowSymlink: flagOn(flags, 'follow-symlink', 'allow-symlink'),
    backup: !flagOn(flags, 'no-backup'),
    dryRun: flagOn(flags, 'dry-run', 'dry'),
    env: flagValue(flags, 'env', undefined),
    force: flagOn(flags, 'force', 'f'),
    keep: String(flagValue(flags, 'keep', 'last') || 'last').toLowerCase(),
    maxFileBytes: numberFlag(flags, 'max-bytes', undefined),
    mode: flagValue(flags, 'mode', undefined),
    policy: !flagOn(flags, 'no-policy'),
    production: flagOn(flags, 'production', 'prod') ? true : undefined,
    reload: flagOn(flags, 'reload'),
    schema: flagValue(flags, 'schema', undefined),
    strict: flagOn(flags, 'strict'),
    warnUnknown: flagOn(flags, 'warn-unknown'),
  };
}

export function printAudit(command, result) {
  command.section('RawNode Environment Audit');
  command.table([
    ['Field', 'Value'],
    ['File', result.file],
    ['Environment', result.environment],
    ['Assignments', String(result.assignments)],
    ['Unique keys', String(result.uniqueKeys)],
    ['Duplicate keys', String(result.duplicateKeys)],
    ['Malformed lines', String(result.malformedLines)],
    ['Unquoted # values', String(result.unquotedHashValues)],
    ['Secret-like keys', String(result.secretKeys)],
    ['Permissions', result.mode],
    ['Fingerprint', `${result.structuralFingerprint.slice(0, 16)}…`],
  ]);

  if (!result.issues.length) {
    command.success('Environment file passed the audit.');
    return;
  }

  command.section('Diagnostics');
  for (const item of result.issues) {
    const label = item.severity === 'error'
      ? command.red('ERROR')
      : item.severity === 'warning'
        ? command.yellow('WARN')
        : command.cyan('INFO');
    const location = item.line ? ` line ${item.line}` : '';
    command.line(`${label.padEnd(14)} ${String(item.code || '').padEnd(30)} ${item.message}${location}`);
  }
}

export function setExitCode(ok) {
  return ok ? 0 : 1;
}

export async function readStdin(options = {}) {
  const maxBytes = Math.max(1, Number(options.maxBytes) || 1024 * 1024);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > maxBytes) throw new Error(`stdin exceeds ${maxBytes} bytes.`);
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString(options.encoding || 'utf8').replace(/\r?\n$/, '');
}
