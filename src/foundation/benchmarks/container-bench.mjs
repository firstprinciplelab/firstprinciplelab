#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import process from 'node:process';

function arg(name, fallback = null) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : (process.argv[index + 1] ?? true);
}

const loops = Math.max(10_000, Number(arg('--loops', 300_000)) || 300_000);
const warmup = Math.max(1_000, Number(arg('--warmup', 50_000)) || 50_000);
const rounds = Math.max(3, Number(arg('--rounds', 7)) || 7);
const json = arg('--json', false) === true;
const baselinePath = arg('--baseline');

const upgradedModule = await import(new URL('../src/foundation/ServiceContainer.js', import.meta.url));
const Upgraded = upgradedModule.default;
let Baseline = null;
if (baselinePath) {
  const absolute = path.resolve(process.cwd(), String(baselinePath));
  Baseline = (await import(pathToFileURL(absolute).href)).default;
}

const silent = { info() {}, warn() {}, error() {}, debug() {} };

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function measure(fn) {
  for (let i = 0; i < warmup; i++) fn();
  const samples = [];
  let sink = 0;
  for (let round = 0; round < rounds; round++) {
    const started = performance.now();
    for (let i = 0; i < loops; i++) sink ^= Number(fn()?.value ?? fn()?.id ?? 1) | 0;
    const elapsed = performance.now() - started;
    samples.push((loops / elapsed) * 1000);
  }
  return { opsPerSecond: Math.round(median(samples)), samples: samples.map(Math.round), sink };
}

function scenarios(ContainerClass, options = undefined) {
  const create = () => options === undefined
    ? new ContainerClass((key) => key, silent)
    : new ContainerClass((key) => key, silent, options);

  const singleton = create();
  singleton.singleton('service', () => ({ value: 1 }));

  const transient = create();
  transient.transient('service', () => ({ value: 1 }));

  const graph = create();
  graph.instance('a', { value: 1 });
  graph.instance('b', { value: 2 });
  graph.instance('c', { value: 3 });
  class GraphService {
    static dependencies = ['a', 'b', 'c'];
    constructor(a, b, c) { this.value = a.value + b.value + c.value; }
  }
  graph.transient('service', GraphService);

  const aliases = create();
  aliases.instance('service', { value: 1 });
  aliases.alias('alias', 'service');

  const scoped = create();
  scoped.requestScope('service', () => ({ value: 1 }));

  return {
    'warm-singleton': () => measure(() => singleton.resolve('service')),
    'transient-factory': () => measure(() => transient.resolve('service')),
    'three-dependency-class': () => measure(() => graph.resolve('service')),
    'alias-singleton': () => measure(() => aliases.resolve('alias')),
    'request-scope-hit': () => scoped.runInRequestScope(() => measure(() => scoped.resolve('service')), null, { dispose: false }),
  };
}

const implementations = [
  ['upgraded-v1', Upgraded, { profile: 'v1', enableResolveHooks: false }],
  ['upgraded-strict', Upgraded, { profile: 'strict', enableResolveHooks: false }],
];
if (Baseline) implementations.unshift(['baseline-v1', Baseline, undefined]);

const report = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  loops,
  warmup,
  rounds,
  implementations: {},
};

for (const [name, Class, options] of implementations) {
  const suite = scenarios(Class, options);
  report.implementations[name] = {};
  for (const [scenario, run] of Object.entries(suite)) {
    report.implementations[name][scenario] = run();
  }
}

if (Baseline) {
  report.relativeToBaseline = {};
  for (const name of ['upgraded-v1', 'upgraded-strict']) {
    report.relativeToBaseline[name] = {};
    for (const scenario of Object.keys(report.implementations['baseline-v1'])) {
      const baseline = report.implementations['baseline-v1'][scenario].opsPerSecond;
      const current = report.implementations[name][scenario].opsPerSecond;
      report.relativeToBaseline[name][scenario] = Number(((current / baseline - 1) * 100).toFixed(2));
    }
  }
}

if (json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
else {
  for (const [name, suite] of Object.entries(report.implementations)) {
    process.stdout.write(`\n${name}\n`);
    for (const [scenario, result] of Object.entries(suite)) {
      process.stdout.write(`  ${scenario.padEnd(24)} ${result.opsPerSecond.toLocaleString()} ops/s\n`);
    }
  }
}
