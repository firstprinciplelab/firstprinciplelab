'use strict';

import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { withTimeout, delay, mapLimit } from '../internal/async.mjs';
import { runWithExecutionContext } from './ExecutionContext.mjs';
import { serializeError, TimeoutFailure } from './errors.mjs';
import { FixtureResolver } from '../fixtures/FixtureResolver.mjs';
import { MockSandbox } from '../mocking/MockSandbox.mjs';
import { ResourceTracker } from '../workers/ResourceTracker.mjs';

class DynamicSkip extends Error {
  constructor(reason = 'Skipped by test.') { super(reason); this.name = 'DynamicSkip'; this.code = 'RNT_DYNAMIC_SKIP'; }
}

function matchesFilters(test, config, hasOnly, ancestors = []) {
  const modes = [...ancestors.map((suite) => suite.mode), test.mode];
  if (modes.includes('skip') || modes.includes('todo')) return { selected: true, mode: modes.includes('todo') ? 'todo' : 'skip' };
  if (hasOnly && !modes.includes('only')) return { selected: false, mode: 'filtered' };
  const grep = config.filters?.grep;
  if (grep) {
    const expression = grep instanceof RegExp ? grep : new RegExp(String(grep), 'i');
    const matched = expression.test(test.path.join(' > '));
    if (config.filters?.invert ? matched : !matched) return { selected: false, mode: 'filtered' };
  }
  const tags = new Set(test.tags || []);
  const required = config.filters?.tags || [];
  if (required.length && !required.every((tag) => tags.has(tag))) return { selected: false, mode: 'filtered' };
  const excluded = config.filters?.excludeTags || [];
  if (excluded.some((tag) => tags.has(tag))) return { selected: false, mode: 'filtered' };
  return { selected: true, mode: test.mode };
}

function collectSelected(suite, config, hasOnly, ancestors = [], output = []) {
  const nextAncestors = suite.parent ? [...ancestors, suite] : ancestors;
  for (const item of suite.items) {
    if (item.type === 'test') {
      const selection = matchesFilters(item, config, hasOnly, nextAncestors);
      if (selection.selected) output.push({ test: item, suites: nextAncestors, mode: selection.mode });
    } else collectSelected(item, config, hasOnly, nextAncestors, output);
  }
  return output;
}

function suiteHasSelected(suite, selectedIds) {
  for (const item of suite.items) {
    if (item.type === 'test' && selectedIds.has(item.id)) return true;
    if (item.type === 'suite' && suiteHasSelected(item, selectedIds)) return true;
  }
  return false;
}


function approximateBytes(value) {
  if (value == null) return 0;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (Buffer.isBuffer(value)) return value.length;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  if (value instanceof ArrayBuffer) return value.byteLength;
  try { return Buffer.byteLength(JSON.stringify(value)); }
  catch { return Buffer.byteLength(String(value)); }
}

function createAttachment(name, value, options, limit) {
  const normalizedName = String(name ?? '').trim();
  if (!normalizedName) throw new TypeError('Attachment name cannot be empty.');
  const size = approximateBytes(value);
  if (size > limit) {
    const error = new RangeError(`Attachment '${normalizedName}' is ${size} bytes, exceeding the configured ${limit}-byte limit.`);
    error.code = 'RNT_ATTACHMENT_TOO_LARGE';
    error.attachment = normalizedName;
    error.size = size;
    error.limit = limit;
    throw error;
  }
  return { name: normalizedName, value, size, ...(options || {}) };
}

function aggregateErrors(primary, cleanupErrors) {
  if (!cleanupErrors.length) return primary;
  if (!primary && cleanupErrors.length === 1) return cleanupErrors[0];
  return new AggregateError(primary ? [primary, ...cleanupErrors] : cleanupErrors, 'Test execution and cleanup produced multiple failures.', { cause: primary || undefined });
}

export class TestExecutor {
  constructor({ registry, config, snapshots, emit, workerId = null, fileId = null } = {}) {
    this.registry = registry;
    this.config = config;
    this.snapshots = snapshots;
    this.emitCallback = emit || (async () => {});
    this.workerId = workerId;
    this.fileId = fileId;
    this.fixtureResolver = new FixtureResolver(registry.fixtures, { events: (type, payload, context) => this.emit(type, payload, context) });
    this.resourceTracker = new ResourceTracker(config.resources).start();
    this.results = [];
    this.abortController = new AbortController();
  }

  async emit(type, payload, context = {}) {
    return this.emitCallback(type, payload, {
      workerId: this.workerId,
      fileId: this.fileId,
      suiteId: context.suiteId,
      testId: context.testId,
      attempt: context.attempt,
    });
  }

  async run() {
    this.registry.seal();
    const selected = collectSelected(this.registry.root, this.config, this.registry.hasOnly);
    const selectedById = new Map(selected.map((item) => [item.test.id, item]));
    const selectedIds = new Set(selectedById.keys());
    try {
      await this._runSuite(this.registry.root, [], selectedById, selectedIds);
    } finally {
      try { await this.fixtureResolver.dispose(); } catch (error) {
        this.results.push({
          id: 'fixture-cleanup', name: 'fixture cleanup', path: ['fixture cleanup'], status: 'failed', durationMs: 0,
          error: serializeError(error), infrastructure: true,
        });
      }
      this.resourceTracker.stop();
    }
    const counts = { total: this.results.length, passed: 0, failed: 0, skipped: 0, todo: 0, flaky: 0, expectedFailures: 0 };
    for (const result of this.results) {
      if (result.status === 'passed') counts.passed++;
      else if (result.status === 'failed') counts.failed++;
      else if (result.status === 'todo') counts.todo++;
      else counts.skipped++;
      if (result.flaky) counts.flaky++;
      if (result.expectedFailure) counts.expectedFailures++;
    }
    return { ...counts, tests: this.results, failures: this.results.filter((result) => result.status === 'failed').map((result) => result.error) };
  }

  async _runSuite(suite, ancestors, selectedById, selectedIds) {
    if (!suiteHasSelected(suite, selectedIds)) return;
    const path = suite.path;
    if (suite.parent) await this.emit('suite:start', { name: suite.name, path }, { suiteId: suite.id });
    let beforeAllError = null;
    try {
      for (const hook of suite.hooks.beforeAll) await this._runHook(hook, { suite, test: null, attempt: 1 });
    } catch (error) { beforeAllError = error; }

    const inherited = [...ancestors, suite];
    if (beforeAllError) {
      for (const selected of collectSelected(suite, this.config, this.registry.hasOnly, ancestors)) {
        if (!selectedIds.has(selected.test.id)) continue;
        const result = {
          id: selected.test.id,
          name: selected.test.name,
          path: selected.test.path,
          status: 'failed',
          durationMs: 0,
          attempts: 0,
          error: serializeError(beforeAllError),
          hook: 'beforeAll',
        };
        this.results.push(result);
        await this.emit('test:fail', result, { suiteId: selected.test.suiteId, testId: selected.test.id });
      }
    } else {
      let concurrent = [];
      const flushConcurrent = async () => {
        if (!concurrent.length) return;
        const batch = concurrent;
        concurrent = [];
        await mapLimit(batch, this.config.testConcurrency, (item) => this._runSelectedTest(item, inherited));
      };

      for (const item of suite.items) {
        if (item.type === 'suite') {
          await flushConcurrent();
          await this._runSuite(item, inherited, selectedById, selectedIds);
          continue;
        }
        const selected = selectedById.get(item.id);
        if (!selected) continue;
        if (item.concurrent && this.config.testConcurrency > 1) concurrent.push(selected);
        else {
          await flushConcurrent();
          await this._runSelectedTest(selected, inherited);
        }
      }
      await flushConcurrent();
    }

    const afterAllErrors = [];
    for (const hook of suite.hooks.afterAll) {
      try { await this._runHook(hook, { suite, test: null, attempt: 1 }); } catch (error) { afterAllErrors.push(error); }
    }
    try { await this.fixtureResolver.disposeSuite(suite.id); } catch (error) { afterAllErrors.push(error); }
    if (afterAllErrors.length) {
      const error = afterAllErrors.length === 1 ? afterAllErrors[0] : new AggregateError(afterAllErrors, `afterAll cleanup failed for ${path.join(' > ')}`);
      const result = {
        id: `${suite.id}:afterAll`, name: `${suite.name || '<root>'} afterAll`, path: [...path, 'afterAll'], status: 'failed',
        durationMs: 0, attempts: 1, error: serializeError(error), hook: 'afterAll', infrastructure: true,
      };
      this.results.push(result);
      await this.emit('hook:fail', result, { suiteId: suite.id });
    }
    if (suite.parent) await this.emit('suite:complete', { name: suite.name, path }, { suiteId: suite.id });
  }

  async _runSelectedTest(selected, suites) {
    const test = selected.test;
    if (selected.mode === 'skip' || selected.mode === 'todo') {
      const status = selected.mode === 'todo' ? 'todo' : 'skipped';
      const result = { id: test.id, name: test.name, path: test.path, tags: test.tags, status, durationMs: 0, attempts: 0 };
      this.results.push(result);
      await this.emit(status === 'todo' ? 'test:todo' : 'test:skip', result, { suiteId: test.suiteId, testId: test.id });
      return;
    }

    let finalResult;
    let attempt = 0;
    const maxAttempts = test.retries + 1;
    while (attempt < maxAttempts) {
      attempt++;
      const checkpoint = this.snapshots.checkpoint();
      const result = await this._runAttempt(test, suites, attempt);
      if (result.status === 'passed') {
        finalResult = { ...result, attempts: attempt, flaky: attempt > 1 };
        break;
      }
      finalResult = { ...result, attempts: attempt };
      if (attempt < maxAttempts) {
        this.snapshots.rollback(checkpoint);
        await this.emit('test:retry', { id: test.id, name: test.name, path: test.path, attempt, maxAttempts, error: result.error }, { suiteId: test.suiteId, testId: test.id, attempt });
        const wait = Math.min(test.retryDelay * Math.pow(test.retryBackoff, attempt - 1), this.config.retries.maxDelayMs);
        if (wait > 0) await delay(wait, { signal: this.abortController.signal });
      }
    }
    this.results.push(finalResult);
    await this.emit(finalResult.status === 'passed' ? 'test:pass' : finalResult.status === 'skipped' ? 'test:skip' : 'test:fail', finalResult, { suiteId: test.suiteId, testId: test.id, attempt: finalResult.attempts });
  }

  async _runAttempt(test, suites, attempt) {
    const startedAt = performance.now();
    const controller = new AbortController();
    const mock = new MockSandbox({
      allowGlobalMutations: !(test.concurrent && this.config.testConcurrency > 1),
      contextName: `concurrent test '${test.path.join(' > ')}'`,
    });
    const fixtureRecords = [];
    const cleanups = [];
    const logs = [];
    const attachments = [];
    const assertions = { count: 0, expected: null, requireAny: false, softFailures: [] };
    const snapshotScope = this.snapshots.createScope(test.path);
    const context = {
      testId: test.id,
      suiteId: test.suiteId,
      attempt,
      seed: this.config.seed,
      signal: controller.signal,
      assertions,
      snapshots: snapshotScope,
      mock,
      fixtureRecords,
      fixtures: Object.create(null),
      logs,
      attachments,
      file: this.fileId,
      project: this.config.name,
      test: null,
    };
    const publicContext = {
      signal: controller.signal,
      attempt,
      seed: this.config.seed,
      project: this.config.name,
      file: this.fileId,
      test,
      mock,
      fixtures: context.fixtures,
      use: (name) => this.fixtureResolver.resolve(name, context),
      cleanup: (handler) => { if (typeof handler === 'function') cleanups.push(handler); },
      skip: (reason) => { throw new DynamicSkip(reason); },
      fail: (message = 'Test failed.') => { throw new Error(message); },
      log: (level, ...args) => logs.push({ level, args, timestamp: Date.now() }),
      attach: (name, value, options = {}) => attachments.push(createAttachment(
        name,
        value,
        options,
        this.config.security.maxAttachmentBytes,
      )),
      step: (name, handler) => this._runStep(name, handler, context, publicContext),
    };
    context.test = publicContext;

    await this.emit('test:start', { id: test.id, name: test.name, path: test.path, tags: test.tags, attempt }, { suiteId: test.suiteId, testId: test.id, attempt });
    let primaryError = null;
    let dynamicStatus = null;
    const cleanupErrors = [];
    const eventLoop = this.config.strictNonBlocking.mode !== 'off' ? monitorEventLoopDelay({ resolution: 10 }) : null;
    eventLoop?.enable();
    try {
      await runWithExecutionContext(context, async () => {
        context.fixtures = await this.fixtureResolver.resolveMany(test.fixtures, context);
        publicContext.fixtures = context.fixtures;
        for (const suite of suites) for (const hook of suite.hooks.beforeEach) await this._runHook(hook, { suite, test, attempt, executionContext: context, publicContext });
        await withTimeout(
          () => test.handler(publicContext),
          test.timeout,
          {
            signal: this.abortController.signal,
            controller,
            errorFactory: (milliseconds) => new TimeoutFailure(`Test '${test.path.join(' > ')}' timed out after ${milliseconds}ms.`, { details: { testId: test.id, attempt } }),
          },
        );
      });
    } catch (error) {
      if (error instanceof DynamicSkip) dynamicStatus = 'skipped';
      else primaryError = error;
    } finally {
      for (const suite of [...suites].reverse()) {
        for (const hook of suite.hooks.afterEach) {
          try { await this._runHook(hook, { suite, test, attempt, executionContext: context, publicContext }); } catch (error) { cleanupErrors.push(error); }
        }
      }
      for (const cleanup of cleanups.reverse()) { try { await cleanup(); } catch (error) { cleanupErrors.push(error); } }
      try { await this.fixtureResolver.disposeTest(context); } catch (error) { cleanupErrors.push(error); }
      try { mock.dispose(); } catch (error) { cleanupErrors.push(error); }
      controller.abort(primaryError || new Error('Test completed.'));
      eventLoop?.disable();
    }

    if (!primaryError && assertions.expected !== null && assertions.count !== assertions.expected) {
      primaryError = new Error(`Expected ${assertions.expected} assertions, but ${assertions.count} were executed.`);
      primaryError.code = 'RNT_ASSERTION_COUNT_MISMATCH';
    }
    if (!primaryError && assertions.requireAny && assertions.count === 0) {
      primaryError = new Error('Expected at least one assertion, but none were executed.');
      primaryError.code = 'RNT_ASSERTION_REQUIRED';
    }
    if (assertions.softFailures.length) {
      primaryError = aggregateErrors(
        primaryError,
        [new AggregateError(assertions.softFailures, `${assertions.softFailures.length} soft assertion(s) failed.`)],
      );
    }

    let expectedFailure = false;
    if (test.expectedFailure) {
      expectedFailure = true;
      if (primaryError) {
        // Expected-failure only inverts failures produced by the test body,
        // assertions, fixtures, and beforeEach. Cleanup failures remain real.
        primaryError = null;
      } else if (!dynamicStatus) {
        primaryError = new Error(`Test '${test.path.join(' > ')}' was expected to fail, but it passed.`);
        primaryError.code = 'RNT_EXPECTED_FAILURE_PASSED';
      } else {
        primaryError = new Error(`Test '${test.path.join(' > ')}' was expected to fail, but it was ${dynamicStatus}.`);
        primaryError.code = 'RNT_EXPECTED_FAILURE_NOT_EXECUTED';
        dynamicStatus = null;
      }
    }

    primaryError = aggregateErrors(primaryError, cleanupErrors);
    let status = primaryError ? 'failed' : (dynamicStatus || 'passed');

    const leaks = this.resourceTracker.snapshot(test.id);
    this.resourceTracker.clear(test.id);
    if (leaks.length && this.config.resources.detectLeaks !== 'off') {
      await this.emit('resource:leak', { testId: test.id, resources: leaks }, { suiteId: test.suiteId, testId: test.id, attempt });
      if (this.config.resources.detectLeaks === 'fail' && status === 'passed') {
        status = 'failed';
        primaryError = Object.assign(new Error(`Test left ${leaks.length} asynchronous resource(s) open.`), { code: 'RNT_RESOURCE_LEAK', resources: leaks });
      }
    }

    const eventLoopDelayMs = eventLoop ? Number(eventLoop.max) / 1e6 : 0;
    const eventLoopExceeded = eventLoop && eventLoopDelayMs > this.config.strictNonBlocking.eventLoopDelayMs;
    if (eventLoopExceeded) {
      await this.emit('diagnostic', {
        type: 'event-loop-delay',
        mode: this.config.strictNonBlocking.mode,
        delayMs: eventLoopDelayMs,
        thresholdMs: this.config.strictNonBlocking.eventLoopDelayMs,
        test: test.path.join(' > '),
      }, { suiteId: test.suiteId, testId: test.id, attempt });
    }
    if (eventLoopExceeded && ['enforce', 'all'].includes(this.config.strictNonBlocking.mode) && status === 'passed') {
      status = 'failed';
      primaryError = Object.assign(new Error(`Test blocked the event loop for approximately ${eventLoopDelayMs.toFixed(1)}ms.`), { code: 'RNT_EVENT_LOOP_BLOCKED' });
    }

    return {
      id: test.id,
      name: test.name,
      path: test.path,
      tags: test.tags,
      status,
      expectedFailure,
      attempt,
      durationMs: performance.now() - startedAt,
      assertions: assertions.count,
      logs,
      attachments,
      leaks,
      eventLoopDelayMs,
      error: primaryError ? serializeError(primaryError) : null,
    };
  }

  async _runHook(hook, { suite, test, attempt, executionContext = null, publicContext = null }) {
    const context = executionContext || {
      testId: test?.id || null,
      suiteId: suite.id,
      attempt,
      signal: this.abortController.signal,
      assertions: { count: 0, softFailures: [] },
      snapshots: this.snapshots.createScope(test?.path || suite.path),
      fixtureRecords: [],
      fixtures: Object.create(null),
    };
    const visible = publicContext || { signal: context.signal, attempt, seed: this.config.seed, suite, test };
    const startedAt = performance.now();
    await this.emit('hook:start', { id: hook.id, type: hook.hookType, suite: suite.path, test: test?.path || null }, { suiteId: suite.id, testId: test?.id, attempt });
    try {
      await runWithExecutionContext(context, () => withTimeout(
        () => hook.handler(visible),
        hook.timeout,
        { signal: this.abortController.signal, errorFactory: (milliseconds) => new TimeoutFailure(`${hook.hookType} hook in '${suite.path.join(' > ') || '<root>'}' timed out after ${milliseconds}ms.`) },
      ));
      await this.emit('hook:complete', { id: hook.id, type: hook.hookType, durationMs: performance.now() - startedAt }, { suiteId: suite.id, testId: test?.id, attempt });
    } catch (error) {
      await this.emit('hook:fail', { id: hook.id, type: hook.hookType, durationMs: performance.now() - startedAt, error: serializeError(error) }, { suiteId: suite.id, testId: test?.id, attempt });
      throw error;
    }
  }

  async _runStep(name, handler, context, publicContext) {
    const startedAt = performance.now();
    await this.emit('step:start', { name }, { suiteId: context.suiteId, testId: context.testId, attempt: context.attempt });
    try {
      const value = await handler(publicContext);
      await this.emit('step:complete', { name, durationMs: performance.now() - startedAt }, { suiteId: context.suiteId, testId: context.testId, attempt: context.attempt });
      return value;
    } catch (error) {
      await this.emit('step:fail', { name, durationMs: performance.now() - startedAt, error: serializeError(error) }, { suiteId: context.suiteId, testId: context.testId, attempt: context.attempt });
      throw error;
    }
  }
}
