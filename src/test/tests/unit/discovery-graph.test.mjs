'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { ConfigLoader } from 'rawnode-test/config';
import { GlobMatcher, FileDiscovery, DependencyGraph } from 'rawnode-test';

test('glob matcher handles globstar, braces, classes, and question marks', () => {
  const matcher = new GlobMatcher(['**/*.{test,spec}.mjs', 'src/[ab]?.js']);
  assert.equal(matcher.matches('tests/a.test.mjs'), true);
  assert.equal(matcher.matches('deep/nested/b.spec.mjs'), true);
  assert.equal(matcher.matches('src/a1.js'), true);
  assert.equal(matcher.matches('src/c1.js'), false);
});

test('discovery and dependency graph select transitive impacted tests', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rnt-graph-'));
  await mkdir(path.join(root, 'src'), { recursive: true });
  await mkdir(path.join(root, 'tests'), { recursive: true });
  await writeFile(path.join(root, 'src', 'math.mjs'), 'export const add=(a,b)=>a+b;\n');
  await writeFile(path.join(root, 'src', 'service.mjs'), "import { add } from './math.mjs'; export const total=()=>add(1,2);\n");
  await writeFile(path.join(root, 'tests', 'service.test.mjs'), "import { total } from '../src/service.mjs'; void total;\n");
  const config = await new ConfigLoader({ cwd: root }).load({ config: { roots: ['tests'], include: ['**/*.test.mjs'] } });
  const files = (await new FileDiscovery(config).discover()).files;
  assert.deepEqual(files, [path.join(root, 'tests', 'service.test.mjs')]);
  const graph = await new DependencyGraph().build(files);
  assert.deepEqual(graph.impacted([path.join(root, 'src', 'math.mjs')]), [path.join(root, 'tests', 'service.test.mjs')]);
  await rm(root, { recursive: true, force: true });
});
