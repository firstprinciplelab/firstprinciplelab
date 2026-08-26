'use strict';






const { DSL } = require('./dsl');
const { Expect } = require('./expect');
const { Mock } = require('./mock');


// Auto-bootstrap when not launched via rnt/worker
if (typeof global.describe !== 'function') {
  const { DSL } = require('./dsl');      // adjust relative paths
  const { Expect } = require('./expect');
  const { Mock } = require('./mock');
  const { SpecReporter } = require('./reporters/spec');

  const BOOT = { timeouts: { test: 5000, hook: 5000, suite: 0 }, bail: false };
  const dsl = new DSL(BOOT);

  global.describe = dsl.describe.bind(dsl);
  global.it = dsl.it.bind(dsl);
  global.test = dsl.it.bind(dsl);
  global.beforeAll = dsl.beforeAll.bind(dsl);
  global.afterAll = dsl.afterAll.bind(dsl);
  global.beforeEach = dsl.beforeEach.bind(dsl);
  global.afterEach = dsl.afterEach.bind(dsl);
  global.expect = (...args) => new Expect(...args);
  global.mock = new Mock();

  process.once('beforeExit', async () => {
    const rep = new SpecReporter();
    rep.onRunStart({ total: 0, seed: 'adhoc', concurrency: 1 });
    const res = await dsl.runAll((ev) => rep.onEvent(ev));
    rep.onRunComplete(res);
    if (res.failed > 0) { process.exitCode = 1; }
  });
}


function describe(name, fn){ return global.describe(name, fn); }
function it(name, optsOrFn, maybeFn){ return global.it(name, optsOrFn, maybeFn); }
const test = it;
function beforeAll(fn){ return global.beforeAll(fn); }
function afterAll(fn){ return global.afterAll(fn); }
function beforeEach(fn){ return global.beforeEach(fn); }
function afterEach(fn){ return global.afterEach(fn); }

function expect(...args){ return global.expect(...args); }
const mock = new Mock();

module.exports = { describe, it, test, beforeAll, afterAll, beforeEach, afterEach, expect, mock };
