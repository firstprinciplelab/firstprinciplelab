'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { access } from 'node:fs/promises';
import { createProject, runCli, parseLastJsonLine, removeProject, readJson } from '../helpers/project.mjs';

test('CLI executes ESM tests with retries, fixtures, todos, snapshots, and JSON/JUnit/HTML artifacts', async () => {
  const project = await createProject({
    type: 'module',
    config: {
      reporters: ['summary', 'json', 'junit', 'html'],
      outputDir: 'reports/test',
      snapshots: { update: true },
    },
    files: {
      'tests/basic.test.mjs': `
import { describe, test, expect, fixture, beforeEach } from 'rawnode-test';
let attempts = 0;
let hooks = 0;
fixture('answer', async () => ({ value: 42 }));
describe('enterprise', () => {
  beforeEach(() => { hooks++; });
  test('passes', async ({ use }) => {
    expect(await use('answer')).toBe(42);
    expect({ user: { id: 7 } }).toEqual({ user: { id: expect.any(Number) } });
  }, { fixtures: ['answer'] });
  test('recovers from a retry', () => {
    attempts++;
    expect(attempts).toBeGreaterThan(1);
  }, { retries: 1 });
  test('snapshot', () => expect({ stable: true, values: new Set([2, 1]) }).toMatchSnapshot('state'));
  test.todo('future work');
});
`,
    },
  });
  try {
    const first = await runCli(project, ['run']);
    assert.equal(first.code, 0, first.stderr || first.stdout);
    const summary = parseLastJsonLine(first.stdout);
    assert.equal(summary.success, true);
    assert.deepEqual(summary.tests, { total: 4, passed: 3, failed: 0, skipped: 0, todo: 1, flaky: 1, expectedFailures: 0 });
    assert.equal(summary.snapshots.added, 1);
    assert.equal(summary.workers.crashed, 0);

    const report = await readJson(path.join(project, 'reports/test/results.json'));
    assert.equal(report.summary.success, true);
    assert.ok(report.events.some((event) => event.type === 'test:retry'));
    await access(path.join(project, 'reports/test/junit.xml'));
    await access(path.join(project, 'reports/test/index.html'));

    const second = await runCli(project, ['run']);
    assert.equal(second.code, 0, second.stderr || second.stdout);
    assert.equal(parseLastJsonLine(second.stdout).snapshots.matched, 1);
  } finally { await removeProject(project); }
});

test('list, inspect, and doctor commands return machine-readable results', async () => {
  const project = await createProject({ files: {
    'tests/list.test.mjs': `import { test } from 'rawnode-test'; test('listed', () => {});`,
  } });
  try {
    const listed = await runCli(project, ['list']);
    assert.equal(listed.code, 0, listed.stderr);
    assert.equal(JSON.parse(listed.stdout).tests[0].name, 'listed');

    const inspected = await runCli(project, ['inspect']);
    assert.equal(inspected.code, 0, inspected.stderr);
    assert.equal(JSON.parse(inspected.stdout).discovery.files.length, 1);

    const doctor = await runCli(project, ['doctor']);
    assert.equal(doctor.code, 0, doctor.stderr);
    assert.equal(JSON.parse(doctor.stdout).ok, true);
  } finally { await removeProject(project); }
});
