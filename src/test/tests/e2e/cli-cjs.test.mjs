'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, runCli, parseLastJsonLine, removeProject } from '../helpers/project.mjs';

test('CLI executes CommonJS tests through the compatibility bridge', async () => {
  const project = await createProject({
    type: 'commonjs',
    files: {
      'tests/legacy.test.cjs': `
const { describe, it, expect, mock, beforeEach, afterEach } = require('rawnode-test');
let active = false;
describe('legacy', () => {
  beforeEach(() => { active = true; });
  afterEach(() => { active = false; });
  it('keeps aliases and mocks', () => {
    const fn = mock((value) => value + 1);
    expect(active).toBe(true);
    expect(fn(2)).toBe(3);
    expect(fn).toHaveBeenCalledWith(2);
  });
  it.each([[1, 2, 3], [2, 4, 6]])('adds %d + %d', (a, b, expected) => expect(a + b).toBe(expected));
});
`,
    },
  });
  try {
    const result = await runCli(project, ['run']);
    assert.equal(result.code, 0, result.stderr || result.stdout);
    const summary = parseLastJsonLine(result.stdout);
    assert.equal(summary.tests.total, 3);
    assert.equal(summary.tests.passed, 3);
    assert.equal(summary.tests.failed, 0);
  } finally { await removeProject(project); }
});

test('plain-node register preload remains compatible and auto-runs collected tests', async () => {
  const project = await createProject({
    type: 'commonjs',
    files: {
      'plain.cjs': `
require('rawnode-test/register');
test('plain node', () => expect(2 + 2).toBe(4));
`,
    },
  });
  try {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const exec = promisify(execFile);
    const result = await exec(process.execPath, ['plain.cjs'], { cwd: project, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
    const summary = JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
    assert.equal(summary.tests.passed, 1);
    assert.equal(summary.success, true);
  } finally { await removeProject(project); }
});
