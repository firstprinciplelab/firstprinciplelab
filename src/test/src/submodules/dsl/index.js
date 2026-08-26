'use strict';
const { setTimeout: delay, clearTimeout: clearDelay } = require('node:timers');

class DSL {
  /**
   * @param {any} cfg
   */
  constructor(cfg) {
    this.cfg = cfg;
    /** @type {Suite[]} */
    this.suites = [];
    /** @type {Suite[]} */
    this.stack = [];
  }

  describe(name, fn) {
    const s = new Suite(name, this.cfg);
    const parent = this.stack[this.stack.length - 1] || null;
    if (parent !== null) { parent.children.push(s); } else { this.suites.push(s); }
    this.stack.push(s);
    try { fn(); } finally { this.stack.pop(); }
  }

  it(name, optsOrFn, maybeFn) {
    /** @type {{tags?:string[], timeout?:number}|undefined} */
    let opts = undefined;
    /** @type {Function} */
    let fn;
    if (typeof optsOrFn === 'function') { fn = optsOrFn; }
    else { opts = optsOrFn || {}; fn = maybeFn; }
    const s = this.stack[this.stack.length - 1];
    if (s === undefined) { throw new Error('`it()` must be inside `describe()`'); }
    s.tests.push(new Test(name, fn, opts || {}, this.cfg));
  }

  beforeAll(fn) { this._pushHook('beforeAll', fn); }
  afterAll(fn) { this._pushHook('afterAll', fn); }
  beforeEach(fn) { this._pushHook('beforeEach', fn); }
  afterEach(fn) { this._pushHook('afterEach', fn); }

  _pushHook(kind, fn) {
    const s = this.stack[this.stack.length - 1];
    if (s === undefined) { throw new Error('hook must be inside `describe()`'); }
    s.hooks[kind].push(fn);
  }

  /**
   * @param {(ev:any)=>void} onEvent
   */
  async runAll(onEvent) {
    let passed = 0, failed = 0, skipped = 0;
    /** @type {any[]} */ const testsOut = [];
    for (const suite of this.suites) {
      onEvent({ kind: 'suite:start', name: suite.name });
      const r = await suite.run(onEvent);
      for (const t of r.tests) { testsOut.push(t); }
      passed += r.passed; failed += r.failed; skipped += r.skipped;
      onEvent({ kind: 'suite:end', name: suite.name });
    }
    return { passed, failed, skipped, tests: testsOut };
  }
}

class Suite {
  constructor(name, cfg) {
    this.name = name;
    this.cfg = cfg;
    this.children = [];
    this.tests = [];
    this.hooks = { beforeAll: [], afterAll: [], beforeEach: [], afterEach: [] };
  }

  async run(onEvent) {
    let passed = 0, failed = 0, skipped = 0;
    /** @type {any[]} */ const testsOut = [];
    await runMany(this.hooks.beforeAll, this.cfg.timeouts.hook, onEvent, this.name, 'beforeAll');

    for (const test of this.tests) {
      const r = await test.run(this.hooks, onEvent);
      testsOut.push(r);
      if (r.status === 'passed') { passed += 1; }
      else if (r.status === 'failed') { failed += 1; }
      else { skipped += 1; }
      if (this.cfg.bail === true && failed > 0) { break; }
    }

    for (const child of this.children) {
      const cr = await child.run(onEvent);
      for (const t of cr.tests) { testsOut.push(t); }
      passed += cr.passed; failed += cr.failed; skipped += cr.skipped;
    }

    await runMany(this.hooks.afterAll, this.cfg.timeouts.hook, onEvent, this.name, 'afterAll');
    return { passed, failed, skipped, tests: testsOut };
  }
}

async function runMany(fns, timeoutMs, onEvent, suiteName, hookName) {
  for (const fn of fns) {
    await runWithTimeout(fn, timeoutMs, onEvent, { suiteName, testName: `(${hookName})` });
  }
}

class Test {
  constructor(name, fn, opts, cfg) {
    this.name = name;
    this.fn = fn;
    this.cfg = cfg;
    this.tags = Array.isArray(opts.tags) === true ? opts.tags : [];
    this.timeout = typeof opts.timeout === 'number' ? opts.timeout : cfg.timeouts.test;
  }


  async run(hooks, onEvent) {
  const start = Date.now();
  onEvent({ kind: 'test:start', name: this.name, tags: this.tags });
  const prevName = global.__RNT_CURRENT_TEST_NAME;
  global.__RNT_CURRENT_TEST_NAME = this.name;
  try {
    for (const h of hooks.beforeEach) { await runWithTimeout(h, this.cfg.timeouts.hook, onEvent, { testName: this.name }); }
    await runWithTimeout(this.fn, this.timeout, onEvent, { testName: this.name });
    for (const h of hooks.afterEach) { await runWithTimeout(h, this.cfg.timeouts.hook, onEvent, { testName: this.name }); }
    const dur = Date.now() - start;
    onEvent({ kind: 'test:pass', name: this.name, duration: dur });
    return { name: this.name, status: 'passed', duration: dur };
  } catch (err) {
    const dur = Date.now() - start;
    onEvent({ kind: 'test:fail', name: this.name, duration: dur, error: serializeError(err) });
    return { name: this.name, status: 'failed', duration: dur, error: serializeError(err) };
  } finally {
    global.__RNT_CURRENT_TEST_NAME = prevName;
  }
}



  async runOLDER(hooks, onEvent) {
  const start = Date.now();
  onEvent({ kind: 'test:start', name: this.name, tags: this.tags });
  const prevName = global.__RNT_CURRENT_TEST_NAME;
  global.__RNT_CURRENT_TEST_NAME = this.name;
  try {
    for (const h of hooks.beforeEach) { await runWithTimeout(h, this.cfg.timeouts.hook, onEvent, { testName: this.name }); }
    await runWithTimeout(this.fn, this.timeout, onEvent, { testName: this.name });
    for (const h of hooks.afterEach) { await runWithTimeout(h, this.cfg.timeouts.hook, onEvent, { testName: this.name }); }
    const dur = Date.now() - start;
    onEvent({ kind: 'test:pass', name: this.name, duration: dur });
    return { name: this.name, status: 'passed', duration: dur };
  } catch (err) {
    const dur = Date.now() - start;
    onEvent({ kind: 'test:fail', name: this.name, duration: dur, error: serializeError(err) });
    return { name: this.name, status: 'failed', duration: dur, error: serializeError(err) };
  } finally {
    global.__RNT_CURRENT_TEST_NAME = prevName;
  }
}


  async runOLD(hooks, onEvent) {
    const start = Date.now();
    onEvent({ kind: 'test:start', name: this.name, tags: this.tags });
    try {
      for (const h of hooks.beforeEach) { await runWithTimeout(h, this.cfg.timeouts.hook, onEvent, { testName: this.name }); }
      await runWithTimeout(this.fn, this.timeout, onEvent, { testName: this.name });
      for (const h of hooks.afterEach) { await runWithTimeout(h, this.cfg.timeouts.hook, onEvent, { testName: this.name }); }
      const dur = Date.now() - start;
      onEvent({ kind: 'test:pass', name: this.name, duration: dur });
      return { name: this.name, status: 'passed', duration: dur };
    } catch (err) {
      const dur = Date.now() - start;
      onEvent({ kind: 'test:fail', name: this.name, duration: dur, error: serializeError(err) });
      return { name: this.name, status: 'failed', duration: dur, error: serializeError(err) };
    }
  }
}

function serializeError(e) {
  if (!e) { return { message: String(e) }; }
  return {
    name: e.name || 'Error',
    message: e.message || String(e),
    stack: e.stack || ''
  };
}

async function runWithTimeout(fn, timeoutMs, onEvent, ctx) {
  const ac = new AbortController();
  /** @type {NodeJS.Timeout|null} */
  let to = null;
  const p = (async () => fn(ac.signal))();
  const t = new Promise((_, rej) => {
    to = setTimeout(() => {
      const err = new Error(`Timeout after ${timeoutMs}ms`);
      err.code = 'RNT_TIMEOUT';
      if (ac.signal.aborted === false) { ac.abort(); }
      rej(err);
    }, timeoutMs);
  });

  try { await Promise.race([p, t]); }
  finally { if (to !== null) { clearTimeout(to); } }
}

module.exports = { DSL };
