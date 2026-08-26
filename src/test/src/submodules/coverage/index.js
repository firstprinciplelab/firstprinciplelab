'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const inspector = require('node:inspector');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');


/* ───────────────────────────────
   Code Coverage via Inspector
──────────────────────────────── */
class Coverage {
    constructor() {
      this.session = new inspector.Session();
      this.session.connect();
    }
    async start() {
      await this.sendCommand('Profiler.enable');
      await this.sendCommand('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    }
    async stop() {
      let coverageData;
      try {
        coverageData = await this.sendCommand('Profiler.takePreciseCoverage');
      } catch (err) {
        if (err.message.includes('Precise coverage has not been started')) {
          coverageData = { result: [] };
        } else {
          throw err;
        }
      }
      try {
        await this.sendCommand('Profiler.stopPreciseCoverage');
      } catch (e) { }
      await this.sendCommand('Profiler.disable');
      this.session.disconnect();
      return coverageData;
    }
    sendCommand(method, params = {}) {
      return new Promise((resolve, reject) => {
        this.session.post(method, params, (err, result) => {
          if (err) reject(err);
          else resolve(result);
        });
      });
    }
  }

  module.exports = Coverage;
