'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { access, readFile } from 'node:fs/promises';
import { createProject, runCli, parseLastJsonLine, removeProject } from '../helpers/project.mjs';

test('reporter failures are isolated, surfaced in the summary, and fail the run', async () => {
  const project = await createProject({
    config: { reporters: [{ name: './reporter.mjs' }, 'summary'] },
    files: {
      'reporter.mjs': `export default class BrokenReporter { handle(event) { if (event.type === 'test:pass') throw new Error('reporter boom'); } }`,
      'tests/pass.test.mjs': `import { test } from 'rawnode-test'; test('passes', () => {});`,
    },
  });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 1, result.stderr || result.stdout);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.success, false);
    assert.equal(summary.reporters.failed, 1);
    assert.ok(summary.failures.some((failure) => failure.code === 'RNT_REPORTER_FAILURE' && /reporter boom/.test(failure.message)));
  } finally { await removeProject(project); }
});

test('parent-side executable plugins never cross the worker boundary', async () => {
  const project = await createProject({
    config: { plugins: ['./plugin.mjs'] },
    files: {
      'plugin.mjs': `
import { writeFile } from 'node:fs/promises';
export default {
  name: 'transfer-safe-plugin',
  async install(context) {
    await writeFile('plugin-installed.txt', 'installed');
    context.on('test:pass', async () => writeFile('plugin-event.txt', 'pass'));
  },
  async dispose() { await writeFile('plugin-disposed.txt', 'disposed'); },
};
`,
      'tests/plugin.test.mjs': `import { test, expect } from 'rawnode-test'; test('plugin-safe worker', () => expect(true).toBe(true));`,
    },
  });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 0, result.stderr || result.stdout);
    assert.equal(parseLastJsonLine(result.stdout).success, true);
    assert.equal(await readFile(path.join(project, 'plugin-installed.txt'), 'utf8'), 'installed');
    assert.equal(await readFile(path.join(project, 'plugin-event.txt'), 'utf8'), 'pass');
    assert.equal(await readFile(path.join(project, 'plugin-disposed.txt'), 'utf8'), 'disposed');
  } finally { await removeProject(project); }
});

test('module-backed fixtures and RawNode application fixtures boot and clean up in file isolation', async () => {
  const project = await createProject({
    config: {
      fixtures: {
        answer: { module: './fixtures.mjs', export: 'answer', scope: 'file' },
      },
      rawnode: {
        enabled: true,
        scope: 'file',
        application: { module: './rawnode-app.mjs', export: 'createApplication' },
      },
    },
    files: {
      'fixtures.mjs': `export function answer() { return { value: 42, dispose() {} }; }`,
      'rawnode-app.mjs': `
import { writeFile } from 'node:fs/promises';
export function createApplication() {
  return {
    phases: [],
    async register() { this.phases.push('register'); },
    async boot() { this.phases.push('boot'); },
    async start() { this.phases.push('start'); },
    resolve(key) { if (key === 'logger') return { name: 'fixture-logger' }; return null; },
    async close() { await writeFile('rawnode-cleaned.txt', this.phases.join(',')); },
  };
}
`,
      'tests/rawnode.test.mjs': `
import { test, expect } from 'rawnode-test';
test('uses configured and RawNode fixtures', async ({ use }) => {
  expect(await use('answer')).toBe(42);
  const app = await use('app');
  expect(app.phases).toEqual(['register', 'boot', 'start']);
  expect((await use('logger')).name).toBe('fixture-logger');
}, { fixtures: ['answer', 'app', 'logger'] });
`,
    },
  });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 0, result.stderr || result.stdout);
    assert.equal(parseLastJsonLine(result.stdout).success, true);
    await access(path.join(project, 'rawnode-cleaned.txt'));
    assert.equal(await readFile(path.join(project, 'rawnode-cleaned.txt'), 'utf8'), 'register,boot,start');
  } finally { await removeProject(project); }
});

test('coverage threshold failures make the run fail without corrupting file counts', async () => {
  const project = await createProject({
    config: {
      coverage: {
        enabled: true,
        include: ['src/**/*.mjs'],
        exclude: [],
        reporters: [],
        thresholds: { lines: 101, functions: 0, ranges: 0 },
      },
    },
    files: {
      'src/value.mjs': `export function value() { return 42; }`,
      'tests/coverage.test.mjs': `import { test, expect } from 'rawnode-test'; import { value } from '../src/value.mjs'; test('covered', () => expect(value()).toBe(42));`,
    },
  });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 1, result.stderr || result.stdout);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.success, false);
    assert.equal(summary.files.total, 1);
    assert.equal(summary.files.failed, 0);
    assert.ok(summary.failures.some((failure) => failure.code === 'RNT_COVERAGE_THRESHOLD'));
  } finally { await removeProject(project); }
});

test('failed command re-runs ordinary failed test files from the persistent cache', async () => {
  const project = await createProject({
    config: { cache: { enabled: true, directory: '.rawnode-test/cache', failures: true, durations: true } },
    files: {
      'tests/pass.test.mjs': `import { test } from 'rawnode-test'; test('passes', () => {});`,
      'tests/fail.test.mjs': `import { test } from 'rawnode-test'; test('fails', () => { throw new Error('expected failure'); });`,
    },
  });
  try {
    const first = await runCli(project, ['run']);
    assert.equal(first.code, 1);
    assert.equal(parseLastJsonLine(first.stdout).files.total, 2);

    const second = await runCli(project, ['failed']);
    assert.equal(second.code, 1);
    const summary = parseLastJsonLine(second.stdout);
    assert.equal(summary.files.total, 1);
    assert.equal(summary.tests.total, 1);
    assert.match(summary.failures[0].message, /expected failure/);
  } finally { await removeProject(project); }
});

test('bail-all cancellation remains a failure rather than being mislabeled as an interrupt', async () => {
  const project = await createProject({
    config: { concurrency: 2, bail: true, bailMode: 'all', worker: { infrastructureRetries: 0 } },
    files: {
      'tests/a-fail.test.mjs': `import { test } from 'rawnode-test'; test('fails immediately', () => { throw new Error('stop'); });`,
      'tests/z-wait.test.mjs': `import { test } from 'rawnode-test'; test('waits', async ({ signal }) => new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })), { timeout: 0 });`,
    },
  });
  try {
    const result = await runCli(project, ['run'], { timeout: 5000 });
    assert.equal(result.code, 1, result.stderr || result.stdout);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.interrupted, false);
    assert.equal(summary.exitCode, 1);
    assert.equal(summary.success, false);
  } finally { await removeProject(project); }
});

test('global teardown failures are included before the terminal summary is reported', async () => {
  const project = await createProject({
    config: { globalTeardown: './teardown.mjs' },
    files: {
      'teardown.mjs': `export default async function teardown() { throw new Error('teardown boom'); }`,
      'tests/pass-with-teardown.test.mjs': `import { test } from 'rawnode-test'; test('passes before teardown', () => {});`,
    },
  });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 1, result.stderr || result.stdout);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.tests.passed, 1);
    assert.equal(summary.success, false);
    assert.ok(summary.failures.some((failure) =>
      failure.phase === 'globalTeardown'
      && failure.errors?.some((entry) => /teardown boom/.test(entry.message)),
    ));
  } finally { await removeProject(project); }
});

test('strict non-blocking policy honors syncIo=false and warn emits a visible diagnostic', async () => {
  const disabled = await createProject({
    config: { strictNonBlocking: { mode: 'enforce', syncIo: false }, reporters: ['summary'] },
    files: {
      'tests/sync-disabled.test.mjs': `import fs from 'node:fs'; import { test, expect } from 'rawnode-test'; test('sync allowed by switch', () => expect(fs.statSync(import.meta.filename).isFile()).toBe(true));`,
    },
  });
  try {
    const result = await runCli(disabled, ['run']);
    assert.equal(result.code, 0, result.stderr || result.stdout);
  } finally { await removeProject(disabled); }

  const warned = await createProject({
    config: { strictNonBlocking: { mode: 'warn', syncIo: true }, reporters: ['spec'] },
    files: {
      'tests/sync-warn.test.mjs': `import fs from 'node:fs'; import { test, expect } from 'rawnode-test'; test('sync warning', () => expect(fs.statSync(import.meta.filename).isFile()).toBe(true));`,
    },
  });
  try {
    const result = await runCli(warned, ['run']);
    assert.equal(result.code, 0, result.stderr || result.stdout);
    assert.match(result.stderr, /WARN.*fs\.statSync.*synchronous I\/O/i);
  } finally { await removeProject(warned); }
});

test('concurrent tests cannot mutate worker-global mocking facilities', async () => {
  const project = await createProject({
    config: { testConcurrency: 2 },
    files: {
      'tests/concurrent.test.mjs': `
import { test } from 'rawnode-test';
test.concurrent('tries fake timers', ({ mock }) => { mock.useFakeTimers(); });
test.concurrent('ordinary work', async () => { await Promise.resolve(); });
`,
    },
  });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 1, result.stderr || result.stdout);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.tests.failed, 1);
    assert.ok(summary.failures.some((failure) => failure.code === 'RNT_CONCURRENT_GLOBAL_MUTATION'));
  } finally { await removeProject(project); }
});
