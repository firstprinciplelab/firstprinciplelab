'use strict';

import { createHash, randomBytes } from 'node:crypto';
import { access, chmod, copyFile, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';

export async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

export async function walk(root, options = {}, output = []) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT' && options.optional) return output; throw error; }
  entries.sort((left, right) => left.name.localeCompare(right.name));
  const ignored = new Set(options.ignored || ['.git', 'node_modules']);
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) await walk(absolute, options, output);
    else if (entry.isFile() && (!options.filter || options.filter(absolute))) output.push(absolute);
  }
  return output;
}

export async function sha256File(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}
export function sha256(value) { return createHash('sha256').update(value).digest('hex'); }

export function inside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export async function assertSafeTarget(root, target) {
  const absoluteRoot = path.resolve(root);
  const absolute = path.resolve(target);
  if (!inside(absoluteRoot, absolute)) throw new Error(`Target escapes project root: ${absolute}`);
  try {
    const targetInfo = await lstat(absolute);
    if (targetInfo.isSymbolicLink()) throw new Error(`Refusing to overwrite symlink: ${absolute}`);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  let cursor = path.dirname(absolute);
  while (inside(absoluteRoot, cursor)) {
    try {
      const information = await lstat(cursor);
      if (information.isSymbolicLink()) {
        const resolved = await realpath(cursor);
        if (!inside(absoluteRoot, resolved)) throw new Error(`Target traverses an external symlink: ${cursor} -> ${resolved}`);
      }
    } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    if (cursor === absoluteRoot) break;
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return absolute;
}

export async function atomicWrite(target, data, options = {}) {
  const absolute = path.resolve(target);
  await mkdir(path.dirname(absolute), { recursive: true, mode: 0o755 });
  const nonce = `${process.pid}.${Date.now()}.${randomBytes(6).toString('hex')}`;
  const temporary = path.join(path.dirname(absolute), `.${path.basename(absolute)}.${nonce}.tmp`);
  const backup = path.join(path.dirname(absolute), `.${path.basename(absolute)}.${nonce}.bak`);
  const mode = options.mode ?? 0o644;
  let handle = null;
  let moved = false;
  try {
    handle = await open(temporary, 'wx', mode);
    await handle.writeFile(data);
    if (options.fsync === true) await handle.sync();
    await handle.close(); handle = null;
    if (await exists(absolute)) { await rename(absolute, backup); moved = true; }
    try { await rename(temporary, absolute); }
    catch (error) { if (moved) await rename(backup, absolute).catch(() => {}); throw error; }
    if (moved) await rm(backup, { force: true });
    await chmod(absolute, mode).catch(() => {});
    return absolute;
  } finally {
    await handle?.close?.().catch(() => {});
    await rm(temporary, { force: true }).catch(() => {});
    if (moved && await exists(backup) && !await exists(absolute)) await rename(backup, absolute).catch(() => {});
    await rm(backup, { force: true }).catch(() => {});
  }
}

export async function copyWithMode(source, target) {
  await mkdir(path.dirname(target), { recursive: true, mode: 0o755 });
  await copyFile(source, target);
  const information = await stat(source);
  await chmod(target, information.mode & 0o777).catch(() => {});
}

export async function readJson(file) { return JSON.parse(await readFile(file, 'utf8')); }
export async function writeJson(file, value, options = {}) {
  return await atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`, { mode: options.mode ?? 0o600, fsync: options.fsync });
}

export function parseArgs(argv = process.argv.slice(2)) {
  const args = Object.create(null); const positional = [];
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (!token.startsWith('--')) { positional.push(token); continue; }
    const equal = token.indexOf('=');
    if (equal !== -1) { args[token.slice(2, equal)] = token.slice(equal + 1); continue; }
    const key = token.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) { args[key] = next; index++; }
    else args[key] = true;
  }
  args._ = positional;
  return args;
}

export async function newestDirectory(root) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); } catch { return null; }
  const directories = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const absolute = path.join(root, entry.name);
    const information = await stat(absolute);
    directories.push({ absolute, mtimeMs: information.mtimeMs });
  }
  directories.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return directories[0]?.absolute || null;
}
