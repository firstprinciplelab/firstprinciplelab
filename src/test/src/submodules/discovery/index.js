'use strict';
const path = require('node:path');
const { walk } = require('../utils/fs-glob');

/**
 * @param {any} cfg
 */
async function discoverTests(cfg) {
  /** @type {string[]} */
  const files = [];
  for (const root of cfg.roots) {
    const abs = path.resolve(cfg.rootDir, root);
    const found = await walk(abs, cfg.include, cfg.exclude);
    for (const f of found) { files.push(f); }
  }
  return { files };
}

module.exports = { discoverTests };
