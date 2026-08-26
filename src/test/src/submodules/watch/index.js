'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { schedule } = require('../scheduler');

async function watch({ cfg, discovered, reporters }) {
  console.log('[rnt] Watch mode - press Ctrl+C to exit');
  let files = new Set(discovered.files);
  let running = false;
  let pending = false;

  async function run() {
    if (running === true) { pending = true; return; }
    running = true;
    try {
      await schedule({ cfg, files: Array.from(files), reporters });
    } finally {
      running = false;
      if (pending === true) { pending = false; run(); }
    }
  }

  await run();

  const watcher = fs.watch(cfg.rootDir, { recursive: true }, (_event, fileName) => {
    if (typeof fileName !== 'string') { return; }
    const full = path.resolve(cfg.rootDir, fileName);
    if (files.has(full) === true || shouldPick(full, cfg) === true) {
      files.add(full);
      run();
    }
  });

  // noop - rely on process signals to exit
}

function shouldPick(file, cfg) {
  const { minimatch } = require('./utils/fs-glob.js');
  const rel = require('node:path').relative(cfg.rootDir, file);
  if (cfg.exclude.some((p)=>minimatch(rel, p)===true) === true) { return false; }
  return cfg.include.some((p)=>minimatch(rel, p)===true) === true;
}

module.exports = { watch };
