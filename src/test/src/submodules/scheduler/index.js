'use strict';
const os = require('node:os');
const path = require('node:path');
const { Isolator } = require('../isolator');
const { seededShuffle } = require('../utils/random');

async function schedule({ cfg, files, reporters }) {
  const cpuCount = os.cpus().length || 1;
  let conc = cfg.concurrency;
  let slots = 1;
  if (conc === 'auto') { slots = Math.max(1, Math.min(cpuCount, files.length)); }
  else {
    const n = Number(conc);
    if (Number.isFinite(n) === true && n > 0) { slots = Math.min(n, files.length); }
  }

  const queue = seededShuffle(files, cfg.seed);
  const iso = new Isolator(cfg);
  const state = { total: queue.length, passed: 0, failed: 0, flaky: 0, skipped: 0 };

  reporters.onRunStart({ total: state.total, seed: cfg.seed, concurrency: slots });

  /** @type {Promise<void>[]} */
  const workers = [];
  for (let i = 0; i < slots; i++) {
    workers.push((async () => {
      while (queue.length > 0) {
        const file = queue.shift();
        if (typeof file !== 'string') { break; }

        let attempt = 0;
        let outcome = null;
        while (attempt <= cfg.retries) {
          attempt += 1;
          outcome = await iso.runFile(file, reporters);
          reporters.onFileResult(outcome);
          if (outcome.failed === 0) { break; }
          if (attempt <= cfg.retries) {
            reporters.onRetry({ file, attempt, max: cfg.retries });
          }
        }

        state.passed += outcome.passed;
        state.failed += outcome.failed;
        state.skipped += outcome.skipped;
        if (outcome.failed === 0 && attempt > 1) { state.flaky += 1; }

        if (cfg.bail === true && outcome.failed > 0) {
          // drain queue quickly
          while (queue.length > 0) { queue.pop(); }
          break;
        }
      }
    })());
  }
  await Promise.all(workers);

  reporters.onRunComplete(state);
  return state;
}

module.exports = { schedule };
