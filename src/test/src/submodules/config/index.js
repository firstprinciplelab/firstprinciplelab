'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');

const DEFAULTS = {
  name: 'rawnode-test',
  roots: ['.'],
  include: ['**/*.test.js', '**/*.spec.js', '__tests__/**/*.js'],
  exclude: ['node_modules/**', 'dist/**', 'coverage/**'],
  concurrency: 'auto',
  timeouts: { test: 5000, hook: 5000, suite: 0 },
  retries: 0,
  bail: false,
  seed: 'auto',
  filters: { grep: null, tags: [] },
  reporter: 'spec',
  outputDir: 'reports',
  coverage: { enabled: false, threshold: 0, html: true, lcov: true, json: true },
  snapshots: { update: false },
  strictNonBlocking: false,
  failOnRealNetwork: false,
  plugins: []
};

async function exists(p) { try { await fs.access(p); return true; } catch { return false; } }

/**
 * @param {string} cwd
 * @param {string|undefined} configFromCli
 */
async function loadConfig(cwd, configFromCli) {
  const cands = [];
  if (typeof configFromCli === 'string') { cands.push(path.resolve(cwd, configFromCli)); }
  cands.push(path.resolve(cwd, 'rawnode.test.json'));
  cands.push(path.resolve(cwd, 'rawnode.test.js'));

  let user = {};
  for (const p of cands) {
    const ok = await exists(p);
    if (ok === true) {
      if (p.endsWith('.json')) {
        user = JSON.parse(await fs.readFile(p, 'utf8'));
      } else {
        // CJS-only load to preserve zero-deps; user may export config object
        const mod = require(p);
        user = typeof mod === 'function' ? await mod() : mod;
      }
      break;
    }
  }
  const cfg = merge(DEFAULTS, user);
  if (cfg.seed === 'auto') { cfg.seed = String(Date.now()); }
  cfg.rootDir = cwd;
  cfg.outputDir = path.resolve(cwd, cfg.outputDir);
  return cfg;
}

function merge(base, extra) {
  /** @type {any} */
  const out = { ...base };
  for (const k of Object.keys(extra || {})) {
    const v = extra[k];
    if (v && typeof v === 'object' && Array.isArray(v) === false) {
      out[k] = merge(base[k] || {}, v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

module.exports = { loadConfig };
