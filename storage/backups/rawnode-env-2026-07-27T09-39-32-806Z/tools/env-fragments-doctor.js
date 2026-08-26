#!/usr/bin/env node
'use strict';

import { access, readdir, readFile, stat } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd());
const json = process.argv.includes('--json');
const environment = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const secretFile = path.join(root, '.env.secrets.local');
const localFile = path.join(root, '.env.local');
const fragmentDirectory = path.join(root, '.env.d');
const environmentFile = path.join(root, '.env.environments', `${environment}.env`);
const files = [path.join(root, '.env'), secretFile];

const diagnostics = [];
const origins = new Map();
const SECRET_EXACT = new Set(['APP_KEY', 'RAWNODE_APP_KEY', 'HASH_PEPPER', 'AUTH_PASSWORD_PEPPER', 'SESSION_KEY_PRIMARY']);
const SECRET_SUFFIXES = [
  '_SECRET', '_SECRETS', '_PASSWORD', '_PASS', '_PEPPER', '_API_KEY',
  '_SIGNING_KEY', '_PRIVATE_KEY', '_PRIVATE_KEY_PEM', '_CLIENT_SECRET',
  '_REFRESH_TOKEN', '_APP_PASS', '_ENCRYPTION_KEY', '_HMAC_KEY',
  '_SECRET_ACCESS_KEY', '_ACCESS_KEY_ID',
];
function isSecretKey(key) {
  return SECRET_EXACT.has(key) || SECRET_SUFFIXES.some((suffix) => key.endsWith(suffix));
}

function diagnostic(severity, code, message, details = {}) {
  diagnostics.push({ severity, code, message, ...details });
}

async function exists(file) {
  try { await access(file, fs.constants.F_OK); return true; }
  catch { return false; }
}

async function fragments() {
  try {
    const entries = await readdir(fragmentDirectory, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.env'))
      .map((entry) => path.join(fragmentDirectory, entry.name))
      .sort((left, right) => path.basename(left).localeCompare(path.basename(right)));
  } catch (error) {
    if (error.code === 'ENOENT') {
      diagnostic('error', 'ENV_FRAGMENT_DIRECTORY_MISSING', `Missing fragment directory: ${fragmentDirectory}`);
      return [];
    }
    throw error;
  }
}

function assignments(source) {
  const output = [];
  const lines = source.split(/\r\n|\n|\r/);
  for (let index = 0; index < lines.length; index++) {
    const trimmed = lines[index].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const normalized = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const match = normalized.match(/^([A-Za-z_][A-Za-z0-9_.-]*)\s*=/);
    if (match) output.push({ key: match[1], line: index + 1 });
  }
  return output;
}

const fragmentFiles = await fragments();
files.push(...fragmentFiles, environmentFile, path.join(root, `.env.${environment}.local`), localFile);

for (const file of files) {
  if (!(await exists(file))) continue;
  const source = await readFile(file, 'utf8');
  for (const assignment of assignments(source)) {
    const previous = origins.get(assignment.key);
    if (previous) {
      diagnostic(
        environment === 'production' ? 'error' : 'warning',
        'ENV_DUPLICATE_KEY',
        `Duplicate key '${assignment.key}'.`,
        { key: assignment.key, file, line: assignment.line, previousFile: previous.file, previousLine: previous.line },
      );
    }
    origins.set(assignment.key, { file, line: assignment.line });

    if (file !== secretFile && isSecretKey(assignment.key)) {
      diagnostic('warning', 'ENV_SECRET_OUTSIDE_SECRET_FILE', `Secret-like key '${assignment.key}' is outside .env.secrets.local.`, {
        key: assignment.key,
        file,
        line: assignment.line,
      });
    }
  }
}

if (await exists(secretFile)) {
  const information = await stat(secretFile);
  const mode = information.mode & 0o777;
  if ((mode & 0o077) !== 0) {
    diagnostic('warning', 'ENV_SECRET_FILE_PERMISSIONS', '.env.secrets.local is readable by group or others.', {
      file: secretFile,
      mode: `0${mode.toString(8)}`,
      recommendation: 'chmod 600 .env.secrets.local',
    });
  }
} else {
  diagnostic('error', 'ENV_SECRET_FILE_MISSING', 'Missing .env.secrets.local. Copy .env.secrets.example and provide local values.', { file: secretFile });
}

for (const file of fragmentFiles) {
  const name = path.basename(file);
  if (!/^\d{2}-[a-z0-9][a-z0-9-]*\.env$/i.test(name)) {
    diagnostic('warning', 'ENV_FRAGMENT_NAME_NONDETERMINISTIC', `Fragment '${name}' does not use the NN-name.env convention.`, { file });
  }
}

const errors = diagnostics.filter((item) => item.severity === 'error');
const warnings = diagnostics.filter((item) => item.severity === 'warning');
const result = {
  ok: errors.length === 0,
  environment,
  root,
  files: files.filter((file, index, list) => list.indexOf(file) === index),
  fragments: fragmentFiles.length,
  keys: origins.size,
  summary: { errors: errors.length, warnings: warnings.length },
  diagnostics,
};

if (json) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} else {
  process.stdout.write(`RawNode environment fragments: ${result.ok ? 'OK' : 'FAILED'}\n`);
  process.stdout.write(`Environment: ${environment}\nFragments: ${result.fragments}\nKeys: ${result.keys}\nErrors: ${errors.length}\nWarnings: ${warnings.length}\n`);
  for (const item of diagnostics) process.stdout.write(`[${item.severity.toUpperCase()}] ${item.code}: ${item.message}\n`);
}

process.exitCode = result.ok ? 0 : 1;
