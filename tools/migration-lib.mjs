'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Dotenv, diffSnapshots } from '../dotenv/src/index.js';

export const PACKAGE_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const BUNDLED_ENVIRONMENT = path.join(PACKAGE_ROOT, 'environment');

export function parseFlags(argv = process.argv.slice(2)) {
  const options = {};
  const positional = [];
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const equals = arg.indexOf('=');
    if (equals !== -1) {
      options[arg.slice(2, equals)] = arg.slice(equals + 1);
      continue;
    }
    const name = arg.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      options[name] = next;
      index++;
    } else {
      options[name] = true;
    }
  }
  return { options, positional };
}

export function asBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

export async function exists(target) {
  try {
    await fsp.lstat(target);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}

export function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

export function assertInside(root, candidate, label = 'path') {
  if (!inside(root, candidate)) {
    const error = new Error(`${label} escapes the target root: ${candidate}`);
    error.code = 'RAWNODE_ENV_PATH_OUTSIDE_ROOT';
    throw error;
  }
}

export function timestampId(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

export function hashObject(value) {
  const stable = (input) => {
    if (input === null || typeof input !== 'object') return JSON.stringify(input);
    if (Array.isArray(input)) return `[${input.map(stable).join(',')}]`;
    return `{${Object.keys(input).sort().map((key) => `${JSON.stringify(key)}:${stable(input[key])}`).join(',')}}`;
  };
  return `sha256:${crypto.createHash('sha256').update(stable(value)).digest('hex')}`;
}

async function bootstrapEnv(baseFile) {
  try {
    const raw = await fsp.readFile(baseFile, 'utf8');
    const values = {};
    for (const line of raw.split(/\r\n|\n|\r/)) {
      const match = line.trim().match(/^(?:export\s+)?(DOTENV_ENV|APP_ENV|NODE_ENV)\s*=\s*(.*)$/);
      if (!match) continue;
      let value = match[2].trim();
      const quote = value[0];
      if ((quote === '"' || quote === "'") && value.endsWith(quote)) value = value.slice(1, -1);
      else {
        const comment = value.indexOf(' #');
        if (comment !== -1) value = value.slice(0, comment).trim();
      }
      values[match[1]] = value;
    }
    return values.DOTENV_ENV || values.APP_ENV || values.NODE_ENV || 'development';
  } catch (error) {
    if (error.code === 'ENOENT') return 'development';
    throw error;
  }
}

function restoreEnvironment(before) {
  for (const key of Object.keys(process.env)) {
    if (!Object.hasOwn(before, key)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(before)) process.env[key] = value;
}

export async function loadSnapshot(root, { monolithic = false } = {}) {
  const absoluteRoot = path.resolve(root);
  const baseFile = monolithic && !String(root).endsWith(path.sep)
    ? path.resolve(root)
    : path.join(absoluteRoot, '.env');
  const sourceRoot = monolithic ? path.dirname(baseFile) : absoluteRoot;
  const env = await bootstrapEnv(baseFile);
  const before = { ...process.env };

  try {
    const loader = new Dotenv({ enableMetrics: false, processEnvBaseline: {} });
    const result = await loader.configLayeredStream({
      root: sourceRoot,
      env,
      baseFile,
      fragments: !monolithic,
      fragmentDirectory: monolithic ? false : path.join(sourceRoot, '.env.d'),
      environmentDirectory: monolithic ? false : path.join(sourceRoot, '.env.environments'),
      envFile: monolithic ? false : path.join(sourceRoot, '.env.environments', `${env}.env`),
      localFile: monolithic ? false : path.join(sourceRoot, '.env.local'),
      envLocalFile: monolithic ? false : path.join(sourceRoot, `.env.${env}.local`),
      secretFiles: monolithic ? [] : [path.join(sourceRoot, '.env.secrets.local')],
      processEnvPrecedence: false,
      policyIncludesProcessEnv: false,
      enforcePolicy: false,
      sameFileDuplicatePolicy: 'error',
      sameLayerDuplicatePolicy: 'error',
      duplicatePolicy: 'error',
      strictInterpolation: true,
      preserveUnresolved: false,
      enforceRoot: true,
      override: true,
      unsetRemoved: true,
    });

    if (result.error) throw result.error;
    if (result.rejected || result.errors?.length) {
      const error = result.errors?.[0] || new Error('Environment snapshot rejected.');
      error.diagnostics = result.diagnostics || [];
      throw error;
    }

    return {
      snapshot: result.snapshot,
      sourceFiles: result.sourceFiles || [],
      sourcePlan: result.plan || null,
      expansion: result.expansion || null,
      diagnostics: result.diagnostics || [],
    };
  } finally {
    restoreEnvironment(before);
  }
}

export function comparisonReport(left, right) {
  const diff = diffSnapshots(left.snapshot, right.snapshot);
  return {
    equal: diff.changedKeys.length === 0,
    left: left.snapshot.health(),
    right: right.snapshot.health(),
    missing: diff.removed,
    extra: diff.added,
    changed: diff.changed,
    unresolved: right.expansion?.unresolved || [],
    cycles: right.expansion?.cycles || [],
    sourceCount: right.sourcePlan?.sources?.length || right.sourceFiles.length,
  };
}

async function activeAssignmentCount(file) {
  try {
    const raw = await fsp.readFile(file, "utf8");
    return raw.split(/\r\n|\n|\r/).filter((line) => {
      const trimmed = line.trim();
      return trimmed && !trimmed.startsWith("#") && /^(?:export\s+)?[A-Za-z_][A-Za-z0-9_.-]*\s*=/.test(trimmed);
    }).length;
  } catch (error) {
    if (error.code === "ENOENT") return 0;
    throw error;
  }
}

export async function compareCurrentToBundled(root, bundledEnvironment = BUNDLED_ENVIRONMENT, options = {}) {
  const targetRoot = path.resolve(root);
  const baseFile = path.join(targetRoot, ".env");
  const assignments = await activeAssignmentCount(baseFile);
  const hasFragments = await exists(path.join(targetRoot, ".env.d"));
  const baseline = options.baseline || (assignments > 32 ? "monolithic" : (hasFragments ? "modular" : "monolithic"));
  const left = baseline === "modular"
    ? await loadSnapshot(targetRoot)
    : await loadSnapshot(baseFile, { monolithic: true });
  const right = await loadSnapshot(bundledEnvironment);
  return { baseline, rootAssignments: assignments, ...comparisonReport(left, right) };
}

export async function collectEnvironmentTargets(environmentRoot) {
  const entries = await fsp.readdir(environmentRoot, { withFileTypes: true });
  return entries
    .filter((entry) => entry.name.startsWith('.env'))
    .filter((entry) => entry.name !== '.env.manifest.json')
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

export async function copyPath(source, destination) {
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await fsp.cp(source, destination, {
    recursive: true,
    force: true,
    errorOnExist: false,
    preserveTimestamps: true,
  });
}

export async function removePath(target) {
  await fsp.rm(target, { recursive: true, force: true });
}

export async function mergeGitignore(root, additionsFile) {
  const gitignore = path.join(root, '.gitignore');
  const existing = await fsp.readFile(gitignore, 'utf8').catch((error) => error.code === 'ENOENT' ? '' : Promise.reject(error));
  const additions = await fsp.readFile(additionsFile, 'utf8');
  const lines = new Set(existing.split(/\r?\n/));
  const missing = additions.split(/\r?\n/).filter((line) => line && !lines.has(line));
  const next = `${existing.trimEnd()}${existing.trim() ? '\n\n' : ''}${missing.join('\n')}\n`;
  return { path: gitignore, content: next };
}

export async function writeJsonAtomic(file, value, mode = 0o600) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { mode });
  await fsp.rename(temp, file);
  await fsp.chmod(file, mode).catch(() => {});
}

export function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}
