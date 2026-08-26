'use strict';
const { parentPort, workerData } = require('node:worker_threads');
const path = require('node:path');
const url = require('node:url');
const { performance } = require('node:perf_hooks');
const inspector = require('node:inspector');

const { DSL } = require('../dsl');
const { Expect } = require('../expect');
const { Mock } = require('../mock');
const { startCoverage, stopCoverage } = require('../coverage');
const { guardNonBlocking } = require('../guards');

const CONFIG = JSON.parse(process.env.RNT_CONFIG_JSON || '{}');

(async () => {
  if (CONFIG.strictNonBlocking === true) { guardNonBlocking(); }

  const dsl = new DSL(CONFIG);
  // expose globals for tests
  global.describe = dsl.describe.bind(dsl);
  global.it = dsl.it.bind(dsl);
  global.test = dsl.it.bind(dsl);
  global.beforeAll = dsl.beforeAll.bind(dsl);
  global.afterAll = dsl.afterAll.bind(dsl);
  global.beforeEach = dsl.beforeEach.bind(dsl);
  global.afterEach = dsl.afterEach.bind(dsl);
  global.expect = (...args) => new Expect(...args);
  global.mock = new Mock();

  let covSession = null;
  if (CONFIG.coverage === true) {
    covSession = await startCoverage(inspector);
  }

  // Load test file (supports CJS/ESM by extension)
  const file = workerData.file;
  await loadTestFile(file);

  // Execute collected suites/tests
  const res = await dsl.runAll((event) => {
    parentPort.postMessage({ type: 'event', event });
  });

  let coverage = null;
  if (CONFIG.coverage === true) {
    coverage = await stopCoverage(inspector, covSession);
  }

  parentPort.postMessage({
    type: 'result',
    passed: res.passed,
    failed: res.failed,
    skipped: res.skipped,
    tests: res.tests,
    coverage
  });
  process.exit(0);
})().catch((e) => {
  console.error('[worker] Uncaught:', e && e.stack ? e.stack : String(e));
  process.exit(1);
});

/**
 * @param {string} file
 */
async function loadTestFile(file) {
  const ext = path.extname(file);
  if (ext === '.mjs') {
    const href = url.pathToFileURL(file).href;
    await import(href);
  } else {
    require(file);
  }
}
