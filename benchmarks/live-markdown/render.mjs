#!/usr/bin/env node
'use strict';

import { access, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { LiveViewRenderer } from '../../src/live/src/views/LiveViewRenderer.js';

const root = path.resolve(process.cwd());
const viewEntry = path.join(root, 'src/view/index.js');
await access(viewEntry);
const viewModule = await import(pathToFileURL(viewEntry).href);
const RawView = viewModule.RawView || viewModule.default;
const iterations = Math.max(10, Number(process.env.ITERATIONS || 250));
const coldIterations = Math.max(3, Math.min(25, Number(process.env.COLD_ITERATIONS || 8)));
const temporary = await mkdtemp(path.join(tmpdir(), 'rawnode-live-markdown-benchmark-'));

try {
  await mkdir(path.join(temporary, 'live'), { recursive: true });
  await writeFile(path.join(temporary, 'live', 'equivalent.rnv'), '<article><h1>{{ title }}</h1><p>{{ message }}</p><strong>{{ count }}</strong></article>\n');
  await writeFile(path.join(temporary, 'live', 'equivalent.md'), '# [[title]]\n\n[[message]]\n\n**[[count]]**\n');

  const data = { title: 'Equivalent content', message: 'RawNode rendering benchmark.', count: 42 };
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  const cpuStart = process.cpuUsage();
  const memoryStart = process.memoryUsage();

  const coldRnv = await measure(coldIterations, async () => {
    const view = new RawView({ root: temporary, watch: false, markdown: {} });
    return await view.render('live.equivalent', data);
  });
  const coldMarkdown = await measure(coldIterations, async () => {
    const view = new RawView({ root: temporary, watch: false, markdown: {} });
    return await view.renderMarkdown('live.equivalent', data, { toc: false });
  });

  const view = new RawView({ root: temporary, watch: false, markdown: {} });
  await view.render('live.equivalent', data);
  await view.renderMarkdown('live.equivalent', data, { toc: false });

  const warmRnv = await measure(iterations, () => view.render('live.equivalent', data));
  const warmMarkdown = await measure(iterations, () => view.renderMarkdown('live.equivalent', data, { toc: false }));
  const warmDocs = await measure(iterations, () => view.renderDocs('live.equivalent', data, { layout: false, toc: false }));

  class MarkdownBenchmarkComponent extends LiveComponent {
    static key = 'markdown-benchmark';
    static view = { name: 'live.equivalent', format: 'markdown', options: { toc: false } };
  }
  const renderer = new LiveViewRenderer({ view, production: false });
  const component = new MarkdownBenchmarkComponent({ view, viewRenderer: renderer });
  await component.mount(data);
  const liveMarkdown = await measure(iterations, async () => {
    component.state.count = (component.state.count + 1) % 1_000;
    return await renderer.renderHtml(component);
  });

  delay.disable();
  const report = {
    schemaVersion: 1,
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      iterations,
      coldIterations,
      network: false,
      browser: false,
      redis: false,
      database: false,
    },
    scenarios: {
      coldRnv,
      warmRnv,
      coldMarkdown,
      warmMarkdown,
      warmDocs,
      liveMarkdownRerender: liveMarkdown,
    },
    process: {
      cpuMicros: process.cpuUsage(cpuStart),
      memoryDeltaBytes: subtractMemory(process.memoryUsage(), memoryStart),
      eventLoopDelayMs: {
        mean: finite(delay.mean / 1e6),
        max: finite(delay.max / 1e6),
        p99: finite(delay.percentile(99) / 1e6),
      },
    },
    claims: {
      purpose: 'regression evidence for equivalent local RNV and Markdown content',
      productionCapacity: false,
      crossFrameworkComparison: false,
    },
  };

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}

async function measure(count, operation) {
  const samples = [];
  let bytes = 0;
  const started = performance.now();
  for (let index = 0; index < count; index++) {
    const sampleStarted = performance.now();
    const output = await operation(index);
    samples.push(performance.now() - sampleStarted);
    bytes += Buffer.byteLength(String(output || ''));
  }
  const durationMs = performance.now() - started;
  samples.sort((a, b) => a - b);
  return {
    operations: count,
    durationMs: finite(durationMs),
    throughputPerSecond: finite(count / (durationMs / 1_000)),
    p50Ms: finite(percentile(samples, 50)),
    p95Ms: finite(percentile(samples, 95)),
    p99Ms: finite(percentile(samples, 99)),
    outputBytes: bytes,
  };
}

function percentile(values, percentileValue) {
  if (!values.length) return 0;
  const index = Math.min(values.length - 1, Math.max(0, Math.ceil((percentileValue / 100) * values.length) - 1));
  return values[index];
}

function finite(value) {
  return Number.isFinite(value) ? Number(value.toFixed(6)) : 0;
}

function subtractMemory(after, before) {
  return Object.fromEntries(Object.keys(after).map((key) => [key, Number(after[key] || 0) - Number(before[key] || 0)]));
}
