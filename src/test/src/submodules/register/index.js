'use strict';

/**
 * Ad-hoc bootstrap so tests can run with plain `node file.spec.js` (or -r preload).
 * Installs the DSL into `global` and auto-runs the collected tests at process exit.
 * No dependencies; uses the same core pieces as the worker runtime.
 */
if (typeof global.describe !== 'function') {
  const { DSL } = require('../dsl');
  const { Expect } = require('../expect');
  const { Mock } = require('../mock');
  const { SpecReporter } = require('../reporters/spec');

  // Minimal defaults (match controller defaults where sensible)
  const BOOT = { timeouts: { test: 5000, hook: 5000, suite: 0 }, bail: false };

  const dsl = new DSL(BOOT);

  // Expose the DSL globally so user tests can import wrappers or just call globals
  global.describe = dsl.describe.bind(dsl);
  global.it = dsl.it.bind(dsl);
  global.test = dsl.it.bind(dsl);
  global.beforeAll = dsl.beforeAll.bind(dsl);
  global.afterAll = dsl.afterAll.bind(dsl);
  global.beforeEach = dsl.beforeEach.bind(dsl);
  global.afterEach = dsl.afterEach.bind(dsl);
  global.expect = (...args) => new Expect(...args);
  global.mock = new Mock();


  // Provide built-in matchers globally as a fallback so Expect can always see them
(function installMatchersFallback() {
  /** @type {Record<string, Function>} */
  let core = {};
  /** @type {Record<string, Function>} */
  let async = {};

  // Try both layouts to avoid path brittleness
  try {
    core = require('../matchers/core').coreMatchers;
  } catch (e1) {
    try { core = require('./matchers/core').coreMatchers; } catch (e2) { core = {}; }
  }
  try {
    async = require('../matchers/async').asyncMatchers;
  } catch (e1) {
    try { async = require('./matchers/async').asyncMatchers; } catch (e2) { async = {}; }
  }

  if (typeof global.__RNT_EXPECT_EXT === 'undefined') { global.__RNT_EXPECT_EXT = {}; }
  for (const k of Object.keys(core)) { global.__RNT_EXPECT_EXT[k] = core[k]; }
  for (const k of Object.keys(async)) { global.__RNT_EXPECT_EXT[k] = async[k]; }
})();


  // Auto-run once the event loop empties
  let ran = false;
  const runNow = async () => {
    if (ran === true) { return; }
    ran = true;
    const rep = new SpecReporter();
    rep.onRunStart({ total: 0, seed: 'adhoc', concurrency: 1 });
    const res = await dsl.runAll((ev) => rep.onEvent(ev));
    rep.onRunComplete(res);
    if (res.failed > 0) { process.exitCode = 1; }
  };

  process.once('beforeExit', runNow);
  // Ensure results print if the user Ctrl+C’s mid-run
  process.once('SIGINT', async () => { await runNow(); process.exit(); });
}
