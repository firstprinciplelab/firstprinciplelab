'use strict';

// src/console/utils/GeneratorUtils.js

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  atomicWriteFile as writeFileAtomically,
} from '../generation/AtomicWriter.js';

'use strict';



export function resolveAppRoot(app) {
  // Prefer explicit rootPath
  if (app?.rootPath) return String(app.rootPath);

  // basePath can be string OR function depending on Application implementation
  const bp = app?.basePath;

  if (typeof bp === 'function') {
    try {
      const got = bp.call(app);
      if (got) return String(got);
    } catch {
      // ignore and fall back
    }
  }

  if (typeof bp === 'string' && bp) return bp;

  // When running CLI from project root
  return process.cwd();
}


export function normalizeName(name) {
  return String(name ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\./g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .replace(/\/$/, '');
}

/**
 * Ensure a directory exists.
 * Accepts either a directory path OR a file path.
 */
export async function ensureDir(filePath) {
  const p = String(filePath ?? '').trim();
  if (!p) throw new Error('ensureDir() requires a path');

  // Backward-compatible:
  // - If given a file path (has extension), ensure its parent directory.
  // - If given a directory path (no extension), ensure that directory.
  const isFilePath = Boolean(path.extname(p));
  const dir = isFilePath ? path.dirname(p) : p;

  await fs.mkdir(dir, { recursive: true });
}

export async function assertNotExists(filePath, label) {
  try {
    await fs.access(filePath);
    throw new Error(`${label || 'File'} already exists!`);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

/**
 * Simple flag parser.
 * Supports:
 *  - --flag
 *  - --key=value
 *  - --key value
 *
 * Compatibility:
 *  - sets BOTH flags.key AND flags['--key']
 *  - supports short flags: -f, -abc  (letters only)
 */
export function parseFlags(argv = []) {
  const flags = Object.create(null);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (typeof arg !== "string") continue;

    // Long flags: --flag, --key=value, --key value
    if (arg.startsWith("--")) {
      const body = arg.slice(2);
      if (!body) continue;

      // --key=value
      if (body.includes("=")) {
        const [rawKey, rawVal] = body.split("=");
        const key = String(rawKey || "").trim();
        if (!key) continue;

        const val = rawVal === undefined ? true : rawVal;

        flags[key] = val;
        flags[`--${key}`] = val;
        continue;
      }

      // --key value  OR  --flag
      const key = String(body || "").trim();
      if (!key) continue;

      const next = argv[i + 1];
      const hasValue = typeof next === "string" && next !== "" && !next.startsWith("-");
      const val = hasValue ? (i++, next) : true;

      flags[key] = val;
      flags[`--${key}`] = val;
      continue;
    }

    // Short flags: -f or -abc (letters only)
    if (arg.startsWith("-") && !arg.startsWith("--")) {
      const body = arg.slice(1);
      if (!body || !/^[a-zA-Z]+$/.test(body)) continue;

      for (const ch of body) {
        flags[ch] = true;
        flags[`-${ch}`] = true;
      }
    }
  }

  return flags;
}

/**
 * Backward-compatible atomic writer for RawNode generator commands.
 *
 * Supports the legacy form:
 *
 *   atomicWriteFile(filePath, contents, 'utf8')
 *
 * And the modern form:
 *
 *   atomicWriteFile(filePath, contents, {
 *     encoding: 'utf8',
 *     root,
 *     overwrite: false,
 *   })
 */
export async function atomicWriteFile(
  filePath,
  data,
  options = 'utf8',
) {
  const normalized = typeof options === 'string'
    ? { encoding: options }
    : { ...(options || {}) };

  const root = normalized.root
    || await discoverProjectRoot(filePath);

  return await writeFileAtomically(filePath, data, {
    ...normalized,
    root,
    overwrite: normalized.overwrite !== false,
  });
}

async function discoverProjectRoot(filePath) {
  const absolute = path.resolve(String(filePath));
  const cwd = path.resolve(process.cwd());

  if (isInside(cwd, absolute)) {
    return cwd;
  }

  let cursor = path.dirname(absolute);

  while (true) {
    try {
      await fs.access(path.join(cursor, 'package.json'));
      return cursor;
    } catch {
      // Continue searching toward the filesystem root.
    }

    const parent = path.dirname(cursor);

    if (parent === cursor) {
      return path.dirname(absolute);
    }

    cursor = parent;
  }
}

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);

  return relative === ''
    || (
      !relative.startsWith('..')
      && !path.isAbsolute(relative)
    );
}

