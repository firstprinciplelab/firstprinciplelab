#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { LiveComponentTreeRegistry } from '../../src/live/src/components/LiveComponentTreeRegistry.js';
import { LivePropsResolver, prop } from '../../src/live/src/components/LiveProps.js';

class Child { static props = { id: prop('string').required(), title: prop('string').default('') }; }

const iterations = integerArg('--iterations', 5_000);
const children = integerArg('--children', 16);
const resolver = new LivePropsResolver({ production: true, unknown: 'error' });
const samples = [];
const registry = new LiveComponentTreeRegistry({ maxTrees: iterations + 16, maxNodesPerTree: children + 2, strictKeys: true });
const started = performance.now();
for (let index = 0; index < iterations; index++) {
  const before = performance.now();
  const session = registry.beginRender({
    treeId: `benchmark-tree:${index}`,
    componentId: `benchmark-root:${index}`,
    componentName: 'benchmark-root',
    identity: { userHash: 'benchmark', tenantId: 'benchmark' },
  });
  const root = session.mountTarget({ key: '@root' });
  for (let childIndex = 0; childIndex < children; childIndex++) {
    const resolved = await resolver.resolve(Child, { id: String(childIndex), title: `Child ${childIndex}` });
    const relationship = session.resolveChild(root, 'benchmark-child', resolved, { key: `child:${childIndex}` });
    session.markRendered(relationship.node, { html: `<section>${childIndex}</section>`, state: { value: childIndex } });
  }
  session.markRendered(root, { html: '<main></main>', state: {} });
  await session.complete();
  samples.push(performance.now() - before);
}
const durationMs = performance.now() - started;
const report = summarize('component-tree-create-and-finalize', iterations, children, durationMs, samples);
await registry.close();
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

function integerArg(name, fallback) {
  const index = process.argv.indexOf(name);
  const value = Number(index === -1 ? fallback : process.argv[index + 1]);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}
function percentile(sorted, value) {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * value) - 1))] || 0;
}
function summarize(scenario, count, children, durationMs, samples) {
  const sorted = samples.slice().sort((a, b) => a - b);
  return {
    scenario,
    count,
    childrenPerTree: children,
    totalNodes: count * (children + 1),
    durationMs,
    treesPerSecond: count / (durationMs / 1_000),
    nodesPerSecond: (count * (children + 1)) / (durationMs / 1_000),
    latencyMs: { p50: percentile(sorted, 0.50), p95: percentile(sorted, 0.95), p99: percentile(sorted, 0.99), max: sorted.at(-1) || 0 },
    environment: { node: process.version, platform: process.platform, architecture: process.arch },
    scope: 'RawNode-only in-process microbenchmark; no network, browser, database, or competitor claim.',
  };
}
