'use strict';

// src/console/commands/LiveCommandSupport.js

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { currentConsoleBootIntent } from '../execution/ConsoleBootContext.js';

export function parseFlags(argv = process.argv.slice(2)) {
  const flags = Object.create(null);
  const positionals = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (typeof arg !== 'string') continue;

    if (arg.startsWith('--')) {
      const raw = arg.slice(2);
      if (!raw) continue;
      const eq = raw.indexOf('=');
      if (eq >= 0) {
        const key = raw.slice(0, eq);
        const value = raw.slice(eq + 1);
        flags[key] = value === '' ? true : value;
        flags[`--${key}`] = flags[key];
        continue;
      }
      const next = argv[i + 1];
      const hasValue = next && typeof next === 'string' && !next.startsWith('-');
      flags[raw] = hasValue ? (i++, next) : true;
      flags[`--${raw}`] = flags[raw];
      continue;
    }

    if (arg.startsWith('-') && arg.length > 1) {
      for (const ch of arg.slice(1)) {
        flags[ch] = true;
        flags[`-${ch}`] = true;
      }
      continue;
    }

    positionals.push(arg);
  }

  flags._ = positionals;
  return flags;
}

export function flagOn(flags, ...names) {
  return names.some((name) => flags[name] === true || flags[`--${name}`] === true || flags[`-${name}`] === true);
}

export function flagValue(flags, name, fallback = undefined) {
  const value = flags[name] ?? flags[`--${name}`];
  return value === undefined || value === true ? fallback : value;
}

export function parsePositiveInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : fallback;
}

export function safeResolve(app, key, fallback = null) {
  try {
    if (app && typeof app.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

export async function ensureBooted(app, options = {}) {
  if (!app || currentConsoleBootIntent(app)) return app;
  if (typeof app.bootProfile === 'function') {
    return await app.bootProfile(options.profile || 'application', {
      ...options,
      console: true,
      command: options.command || 'console',
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundAutoStart: false,
    });
  }
  if (typeof app.prepareConsole === 'function') return await app.prepareConsole(options);
  return app;
}

export async function resolveLive(app) {
  await ensureBooted(app, { command: 'live', providers: ['LiveServiceProvider'] });
  const live = safeResolve(app, 'live') || safeResolve(app, 'live.runtime');
  if (!live) throw new Error('Could not resolve Live runtime. Is LiveServiceProvider registered?');
  return live;
}

export function wantsJson(command, flags = null) {
  return command?._jsonMode === true || flagOn(flags || parseFlags(), 'json');
}

export function printObject(command, value, flags = null) {
  if (wantsJson(command, flags)) {
    console.log(JSON.stringify(value, null, 2));
    return;
  }
  return value;
}

export function appRoot(app) {
  if (typeof app?.rootPath === 'string' && app.rootPath) return app.rootPath;
  if (typeof app?.basePath === 'function') {
    try { const got = app.basePath(); if (got) return String(got); } catch {}
  }
  if (typeof app?.basePath === 'string' && app.basePath) return app.basePath;
  return process.cwd();
}

export async function exists(filePath) {
  try { await fs.access(filePath); return true; } catch { return false; }
}

export async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

export async function readJsonMaybe(filePath, fallback = null) {
  try { return JSON.parse(await fs.readFile(filePath, 'utf8')); } catch { return fallback; }
}

export async function writeJsonAtomic(filePath, value) {
  await ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, filePath);
}

export async function copyFileAtomic(src, dst) {
  await ensureDir(path.dirname(dst));
  const tmp = `${dst}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  try {
    await pipeline(createReadStream(src), createWriteStream(tmp, { flags: 'w' }));
    await fs.rm(dst, { force: true });
    await fs.rename(tmp, dst);
  } catch (error) {
    try { await fs.rm(tmp, { force: true }); } catch {}
    throw error;
  }
}

export async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  await pipeline(createReadStream(filePath), async function* (source) {
    for await (const chunk of source) {
      hash.update(chunk);
      yield chunk;
    }
  });
  return hash.digest('hex');
}

export function parseJsonInput(raw, fallback = undefined) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return fallback; }
}

export function decodeHtmlAttr(value) {
  return String(value || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function extractLiveAttrs(html) {
  const input = String(html || '');
  const get = (name) => {
    const re = new RegExp(`${name}="([^"]*)"`, 'i');
    const m = input.match(re);
    return m ? decodeHtmlAttr(m[1]) : null;
  };

  const rawData = get('raw-data');
  const rawSnapshot = get('raw-snapshot');

  return {
    data: rawData ? parseJsonInput(rawData, null) : null,
    checksum: get('raw-checksum'),
    snapshot: rawSnapshot ? parseJsonInput(rawSnapshot, null) : null,
    signature: get('raw-signature'),
    cid: get('data-rn-cid'),
  };
}

export function commandNameFromSignature(signature) {
  return String(signature || '').trim().split(/\s+/)[0] || '';
}

export function summarizeHealth(health) {
  return {
    ok: !!health?.ok,
    env: health?.env || process.env.APP_ENV || process.env.NODE_ENV || 'unknown',
    secretConfigured: !!health?.secretConfigured,
    components: Number(health?.components || 0),
    rooms: Number(health?.rooms || 0),
    limits: health?.limits || {},
  };
}

