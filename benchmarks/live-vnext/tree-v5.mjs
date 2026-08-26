#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { LiveComponentTreeRegistry } from '../../src/live/src/components/LiveComponentTreeRegistry.js';
import { LivePropsResolver, prop } from '../../src/live/src/components/LiveProps.js';

class Metric {
  static props = {
    id: prop('string').required().immutable(),
    label: prop('string').required().maxBytes(256),
    value: prop('number').required().coerce(),
  };
}

const children = Math.max(1, Math.min(10_000, Number(process.env.CHILDREN || 1_000)));
const iterations = Math.max(1, Math.min(10_000, Number(process.env.ITERATIONS || 100)));
const identity = Object.freeze({ userHash: 'benchmark-user', tenantId: 'benchmark-tenant' });
const resolver = new LivePropsResolver({ production: true, unknown: 'error' });
const registry = new LiveComponentTreeRegistry({
  strictKeys: true,
  maxNodesPerTree: children + 16,
  maxChildrenPerComponent: children + 16,
});

const resolved = [];
for (let index = 0; index < children; index++) {
  resolved.push(await resolver.resolve(Metric, {
    id: String(index),
    label: `Metric ${index}`,
    value: index,
  }));
}

const initial = measure(async () => {
  const session = registry.beginRender({ componentName: 'benchmark-root', componentId: 'root', treeId: 'benchmark-tree', identity });
  const root = session.mountTarget({ key: '@root' });
  for (let index = 0; index < children; index++) {
    const child = session.resolveChild(root, 'metric', resolved[index], { key: `metric:${index}` });
    session.markRendered(child.node, { html: `<span>${index}</span>`, state: { local: 0 } });
  }
  session.markRendered(root, { html: '<main></main>', state: {} });
  await session.complete();
});
await initial;

const stableSamples = [];
for (let iteration = 0; iteration < iterations; iteration++) {
  stableSamples.push(await duration(async () => {
    const session = registry.beginRender({ componentName: 'benchmark-root', componentId: 'root', treeId: 'benchmark-tree', identity });
    const root = session.mountTarget({ key: '@root' });
    for (let index = 0; index < children; index++) {
      const child = session.resolveChild(root, 'metric', resolved[index], { key: `metric:${index}` });
      session.reuseChild(child.node);
    }
    session.markRendered(root, { html: '<main></main>', state: {} });
    await session.complete();
  }));
}

const propSamples = [];
for (let iteration = 0; iteration < Math.min(iterations, 100); iteration++) {
  const changedIndex = iteration % children;
  const changed = await resolver.resolve(Metric, {
    id: String(changedIndex),
    label: `Metric ${changedIndex} updated ${iteration}`,
    value: changedIndex,
  });
  propSamples.push(await duration(async () => {
    const session = registry.beginRender({ componentName: 'benchmark-root', componentId: 'root', treeId: 'benchmark-tree', identity });
    const root = session.mountTarget({ key: '@root' });
    for (let index = 0; index < children; index++) {
      const props = index === changedIndex ? changed : resolved[index];
      const child = session.resolveChild(root, 'metric', props, { key: `metric:${index}` });
      if (child.propsChanged) {
        session.commitChildProps(child, props);
        session.markRendered(child.node, { html: `<span>${index}</span>`, state: child.node.state }, { targeted: true });
      } else session.reuseChild(child.node);
    }
    session.markRendered(root, { html: '<main></main>', state: {} });
    await session.complete();
  }));
  resolved[changedIndex] = changed;
}

const output = {
  environment: { node: process.version, platform: process.platform, arch: process.arch },
  scenario: { children, iterations },
  initialMs: await initial,
  stableRerenderMs: summarize(stableSamples),
  singlePropChangeMs: summarize(propSamples),
  tree: registry.snapshot(),
  qualification: 'RawNode-only in-process microbenchmark; no browser, network, database, Redis, or cross-framework claim.',
};
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
await registry.close();

function measure(callback) { return duration(callback); }
async function duration(callback) {
  const started = performance.now();
  await callback();
  return performance.now() - started;
}
function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    mean: sorted.reduce((sum, value) => sum + value, 0) / Math.max(1, sorted.length),
    p50: percentile(sorted, 0.50),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted.at(-1) || 0,
  };
}
function percentile(sorted, ratio) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1))];
}
