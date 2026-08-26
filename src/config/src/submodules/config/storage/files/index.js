'use strict';
import fs from "fs";
import path from "path";
import vm from "vm";



//src/submodules/config/storage/files/index.js
// moved import for fs
const fsp = fs.promises;// moved import for path// moved import for vm

function isJSONLike(p) {
  return p.endsWith('.json') || p.endsWith('.jsonc');
}

function stripJSONC(src) {
  // Simple state machine: remove // and /* */ outside of strings.
  let out = '';
  let inStr = false;
  let strQuote = '';
  let esc = false;
  let block = false;
  let line = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    const next = src[i + 1];

    if (block === true) {
      if (ch === '*' && next === '/') { block = false; i += 1; }
      continue;
    }
    if (line === true) {
      if (ch === '\n') { line = false; out += ch; }
      continue;
    }

    if (inStr === true) {
      out += ch;
      if (esc === true) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === strQuote) { inStr = false; strQuote = ''; }
      continue;
    }

    if (ch === '"' || ch === '\'') {
      inStr = true; strQuote = ch; out += ch; continue;
    }
    if (ch === '/' && next === '*') { block = true; i += 1; continue; }
    if (ch === '/' && next === '/') { line = true; i += 1; continue; }

    out += ch;
  }

  return out;
}

async function readJSON(file) {
  const buf = await fsp.readFile(file, { encoding: 'utf8' });
  const src = file.endsWith('.jsonc') ? stripJSONC(buf) : buf;
  return JSON.parse(src);
}

async function readJS(file, allowJS) {
  if (allowJS === false) {
    throw new Error('JS config disabled: ' + file);
  }
  const code = await fsp.readFile(file, { encoding: 'utf8' });
  const sandbox = { module: { exports: {} }, exports: {}, require: undefined };
  vm.createContext(sandbox);
  const wrapped = '(function (module, exports) { ' + code + '\n})';
  const fn = vm.runInContext(wrapped, sandbox, { timeout: 1000, displayErrors: true, filename: file });
  fn(sandbox.module, sandbox.exports);
  const exp = sandbox.module.exports || sandbox.exports;
  if (typeof exp === 'function') {
    const res = exp();
    return (res && typeof res.then === 'function') ? await res : res;
  }
  return exp;
}

async function loadDir(dir, allowJS, maxBytes) {
  const out = {};
  let entries = [];
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch (_e) {
    return out;
  }
  for (let i = 0; i < entries.length; i += 1) {
    const ent = entries[i];
    if (ent.isFile() === false) { continue; }
    // Skip generated compiled snapshot artifacts to avoid self-inclusion
if (ent.name === '.compiled-snapshot.js' ||
    ent.name === '.compiled-snapshot.cjs' ||
    ent.name === '.compiled-snapshot.mjs') {
  continue;
}

    const file = path.join(dir, ent.name);
    const stat = await fsp.stat(file);
    if (typeof maxBytes === 'number' && stat.size > maxBytes) {
      continue;
    }
    if (isJSONLike(file)) {
      const data = await readJSON(file);
      const key = path.basename(file).replace(/\.(jsonc|json)$/i, '');
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') { continue; }
      out[key] = data;
      continue;
    }
    if (file.endsWith('.js') || file.endsWith('.mjs') || file.endsWith('.cjs')) {
      const data = await readJS(file, allowJS);
      const key = path.basename(file).replace(/\.(js|mjs|cjs)$/i, '');
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') { continue; }
      out[key] = data;
    }
  }
  return out;
}

async function readAllLayers(root, env, opts) {
  const allowJS = opts && opts.allowJS === true;
  const maxBytes = (opts && typeof opts.maxBytes === 'number') ? opts.maxBytes : undefined;

  const cfgRoot = path.join(root, 'config');
  const defaultsDir = path.join(cfgRoot, 'defaults');
  const baseDir = cfgRoot;
  const envDir = path.join(cfgRoot, String(env || 'development'));
  const localDir = path.join(cfgRoot, 'local');

  const layers = [];

  // 1: defaults/
  layers.push({ name: 'defaults', data: await loadDir(defaultsDir, allowJS, maxBytes) });

  // 2: config/*
  layers.push({ name: 'base', data: await loadDir(baseDir, allowJS, maxBytes) });

  // 3: config/<env>/*
  layers.push({ name: 'env', data: await loadDir(envDir, allowJS, maxBytes) });

  // 4: config/<env>/overrides.*
  const envOverrides = await loadDir(envDir, allowJS, maxBytes);
  if (envOverrides && typeof envOverrides.overrides === 'object') {
    layers.push({ name: 'env_overrides', data: { overrides: envOverrides.overrides } });
  }

  // 5: config/local/*
  layers.push({ name: 'local', data: await loadDir(localDir, allowJS, maxBytes) });

  return layers;
}

function watchDirs(root, env, debounceMs, onChange) {
  const cfgRoot = path.join(root, 'config');
  const dirs = [cfgRoot, path.join(cfgRoot, 'defaults'), path.join(cfgRoot, String(env || 'development')), path.join(cfgRoot, 'local')];
  const watchers = [];
  let timer = null;
  function debounced() {
    if (timer !== null) { clearTimeout(timer); }
    timer = setTimeout(function () { timer = null; onChange(); }, (typeof debounceMs === 'number' ? debounceMs : 100));
  }
  for (let i = 0; i < dirs.length; i += 1) {
    try {
      const w = fs.watch(dirs[i], { persistent: false }, function () { debounced(); });
      watchers.push(w);
    } catch (_e) { /* ignore */ }
  }
  return function closeAll() {
    for (let i = 0; i < watchers.length; i += 1) {
      try { watchers[i].close(); } catch (_e) { /* ignore */ }
    }
  };
}

export default { readAllLayers, watchDirs };
export  { readAllLayers, watchDirs };


