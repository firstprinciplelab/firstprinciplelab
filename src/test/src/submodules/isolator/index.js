'use strict';
const { Worker } = require('node:worker_threads');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');

class Isolator {
  /**
   * @param {any} cfg
   */
  constructor(cfg) {
    this.cfg = cfg;
    this.tmpRoot = null;
  }

  async ensureTmp() {
    if (this.tmpRoot === null) {
      const base = await fs.mkdtemp(path.join(os.tmpdir(), 'rnt-'));
      this.tmpRoot = base;
    }
    return this.tmpRoot;
  }

  /**
   * @param {string} file
   * @param {import('./reporter-aggregator.js').ReporterAggregator} reporters
   */
  async runFile(file, reporters) {
    await this.ensureTmp();
    const out = { file, passed: 0, failed: 0, skipped: 0, duration: 0, tests: [], coverage: null };

    const workerPath = path.join(__dirname, 'worker.js');
    /** @type {string[]} */
    const execArgv = [];
    // Enable ESM loader for module mocking support
    const loaderPath = path.join(__dirname, 'module-mock', 'esm-loader.mjs');
    execArgv.push('--experimental-loader', loaderPath);

    const env = {
      ...process.env,
      RNT_CONFIG_JSON: JSON.stringify({
        timeouts: this.cfg.timeouts,
        bail: this.cfg.bail,
        updatesSnapshots: this.cfg.snapshots.update === true,
        strictNonBlocking: this.cfg.strictNonBlocking === true,
        failOnRealNetwork: this.cfg.failOnRealNetwork === true,
        coverage: this.cfg.coverage.enabled === true
      })
    };

    const t0 = Date.now();
    const w = new Worker(workerPath, {
      execArgv,
      env,
      workerData: { file }
    });

    await new Promise((resolve, reject) => {
      w.on('message', (m) => {
        if (m && m.type === 'event') {
          reporters.onEvent(m.event);
        } else if (m && m.type === 'result') {
          out.passed = m.passed;
          out.failed = m.failed;
          out.skipped = m.skipped;
          out.tests = m.tests;
          out.coverage = m.coverage || null;
        }
      });
      w.on('error', reject);
      w.on('exit', (code) => {
        out.duration = Date.now() - t0;
        if (code !== 0) { resolve(); } else { resolve(); }
      });
    });

    return out;
  }
}

module.exports = { Isolator };
