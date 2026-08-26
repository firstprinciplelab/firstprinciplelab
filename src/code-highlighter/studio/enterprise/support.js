'use strict';

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UNSAFE = new Set(['__proto__', 'prototype', 'constructor']);

export function isPlain(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  if (seen.has(value)) throw new TypeError('Circular Studio values are not supported.');
  seen.add(value);
  for (const [key, child] of Object.entries(value)) {
    if (UNSAFE.has(key)) throw new TypeError(`Unsafe key [${key}] is not allowed.`);
    deepFreeze(child, seen);
  }
  return Object.freeze(value);
}

function stableValue(value, seen = new WeakSet()) {
  if (value === undefined) return { $undefined: true };
  if (typeof value === 'bigint') return { $bigint: String(value) };
  if (typeof value === 'function') return { $function: value.name || 'anonymous' };
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) throw new TypeError('Circular values cannot be serialized.');
  seen.add(value);
  if (Buffer.isBuffer(value)) return { $buffer: value.toString('base64') };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (Array.isArray(value)) return value.map((entry) => stableValue(entry, seen));
  const out = Object.create(null);
  for (const key of Object.keys(value).sort()) if (!UNSAFE.has(key)) out[key] = stableValue(value[key], seen);
  return out;
}

export function stableStringify(value, space = 0) { return JSON.stringify(stableValue(value), null, space); }
export function sha256(value) { return crypto.createHash('sha256').update(Buffer.isBuffer(value) ? value : Buffer.from(String(value))).digest('hex'); }
export function randomToken(bytes = 32) { return crypto.randomBytes(bytes).toString('base64url'); }
export function parseBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return fallback;
  const text = String(value).trim().toLowerCase();
  if (['1','true','yes','on','enabled'].includes(text)) return true;
  if (['0','false','no','off','disabled'].includes(text)) return false;
  return fallback;
}
export function parseInteger(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const text = String(value ?? '').trim();
  if (!/^[+-]?\d+$/.test(text)) return fallback;
  const number = Number(text);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}
export function parseJson(value, fallback = null) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'object') return value;
  return JSON.parse(String(value));
}
export function slug(value) {
  const result = String(value || '').trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
  if (!result) throw new TypeError('A valid name is required.');
  return result;
}
export function pascal(value) { return slug(value).split('-').map((part) => part[0].toUpperCase() + part.slice(1)).join(''); }
export function identifier(value, label = 'Identifier') {
  const result = String(value || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9]*(?:[.:-][a-z0-9]+)*$/.test(result)) throw new TypeError(`${label} [${result}] is invalid.`);
  return result;
}
function applicationPath(app, key) {
  let value;
  try { value = app?.[key]; } catch { return null; }
  if (typeof value === 'function') { try { value = value.call(app); } catch { return null; } }
  return typeof value === 'string' && value.trim() ? value : null;
}
export function rootOf(app = null, fallback = process.cwd()) {
  for (const value of [applicationPath(app,'rootPath'), applicationPath(app,'basePath'), applicationPath(app,'path'), applicationPath(app,'root'), fallback]) {
    if (typeof value === 'string' && value.trim()) return path.resolve(value);
  }
  return path.resolve(fallback);
}
export function within(root, candidate, label = 'Path') {
  const base = path.resolve(root); const target = path.resolve(base, String(candidate)); const relative = path.relative(base,target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`${label} escapes the application root.`);
  return target;
}
export async function noSymlink(root, target) {
  const base=path.resolve(root); const relative=path.relative(base,path.resolve(target));
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Target escapes application root.');
  let current=base;
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current=path.join(current,segment);
    try { if ((await fs.lstat(current)).isSymbolicLink()) throw new Error(`Symlink target is not allowed: ${current}.`); }
    catch (error) { if (error?.code === 'ENOENT') return; throw error; }
  }
}
export async function atomicWrite(file, value, mode = 0o644) {
  await fs.mkdir(path.dirname(file),{recursive:true,mode:0o755});
  const temp=`${file}.${process.pid}.${crypto.randomBytes(5).toString('hex')}.tmp`;
  const handle=await fs.open(temp,'wx',mode);
  try { await handle.writeFile(value); await handle.sync(); } finally { await handle.close(); }
  await fs.rename(temp,file); await fs.chmod(file,mode); return file;
}
export async function importFresh(file) {
  const info=await fs.stat(file); const url=pathToFileURL(file); url.searchParams.set('v',`${info.mtimeMs}-${info.size}`); return import(url.href);
}
export async function walk(root, extensions = new Set(['.js','.mjs']), max = 10000) {
  const out=[];
  async function visit(dir) {
    for (const entry of await fs.readdir(dir,{withFileTypes:true})) {
      if (out.length >= max) throw new RangeError(`Studio file scan exceeds ${max} files.`);
      const file=path.join(dir,entry.name);
      if (entry.isDirectory()) await visit(file); else if (entry.isFile() && extensions.has(path.extname(file))) out.push(file);
    }
  }
  try { await visit(root); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
  return out.sort();
}
export function resolve(app,key,fallback=null) {
  for (const target of [app,app?.container].filter(Boolean)) for (const method of ['resolve','make','get']) {
    try { if (typeof target?.[method] === 'function') { const value=target[method](key); if (value != null) return value; } } catch {}
  }
  return fallback;
}
export function bind(app,key,value) {
  const target=app?.container || app;
  for (const method of ['has','bound']) { try { if (target?.[method]?.(key)) return true; } catch {} }
  for (const fn of [() => target?.instance?.(key,value), () => target?.singleton?.(key,() => value), () => target?.bind?.(key,() => value), () => target?.set?.(key,value)]) {
    try { const result=fn(); if (result !== undefined || resolve(app,key,null) != null) return true; } catch {}
  }
  return false;
}
export function tag(app,key,tagName='console.command') {
  for (const target of [app,app?.container].filter(Boolean)) {
    try { if (typeof target.tag === 'function') { target.tag(key,tagName); return true; } } catch {}
  }
  return false;
}
export function escapeHtml(value) { return String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;'); }
export function escapeScriptText(value) { return String(value ?? '').replace(/<\/script/gi,'<\\/script'); }
export function option(input,name,fallback=undefined) {
  try { const value=input?.option?.(name); if (value !== undefined) return value; } catch {}
  return input?.options?.[name] ?? input?.[name] ?? fallback;
}
export function argument(input,name,fallback=undefined) {
  try { const value=input?.argument?.(name); if (value !== undefined) return value; } catch {}
  return input?.arguments?.[name] ?? input?.args?.[name] ?? input?.[name] ?? fallback;
}
