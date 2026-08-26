'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, runCli, parseLastJsonLine, removeProject } from '../helpers/project.mjs';

test('worker exit without a result is an explicit infrastructure failure', async () => {
  const project = await createProject({ files: {
    'tests/crash.test.mjs': `process.exit(7);`,
  }, config: { worker: { infrastructureRetries: 0 } } });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 1);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.success, false);
    assert.equal(summary.files.crashed, 1);
    assert.equal(summary.workers.crashed, 1);
    assert.match(summary.failures[0].message, /exited without a result/);
  } finally { await removeProject(project); }
});

test('hard timeout terminates a hung file worker without hanging the CLI', async () => {
  const project = await createProject({
    files: { 'tests/hang.test.mjs': `import { test } from 'rawnode-test'; test('hangs', async () => { setInterval(() => {}, 1000); return new Promise(() => {}); }, { timeout: 0 });` },
    config: { worker: { hardTimeoutMs: 250, infrastructureRetries: 0 }, timeouts: { file: 250, test: 0 } },
  });
  try {
    const result = await runCli(project, ['run'], { timeout: 5000 });
    assert.equal(result.code, 1);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.files.crashed, 1);
    assert.match(summary.failures[0].message, /hard timeout/i);
  } finally { await removeProject(project); }
});

test('fail-on-flaky is opt-in and uses the dedicated exit code', async () => {
  const project = await createProject({
    files: { 'tests/flaky.test.mjs': `import { test } from 'rawnode-test'; let n=0; test('flaky', () => { if (++n < 2) throw new Error('once'); }, { retries: 1 });` },
    config: { failOnFlaky: true },
  });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 2);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.success, true);
    assert.equal(summary.tests.flaky, 1);
    assert.equal(summary.exitCode, 2);
  } finally { await removeProject(project); }
});
