#!/usr/bin/env node
'use strict';

import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import process from 'node:process';
import {
  EditorFactory,
  applyEditorOperationDetailed,
  createDefaultEditorSchema,
  createEditorDocument,
  HtmlRenderer,
} from '../src/editor/index.js';

function integer(value, fallback, min = 1) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.trunc(parsed)) : fallback;
}

function rate(count, elapsedMs) {
  return elapsedMs > 0 ? Math.round((count / elapsedMs) * 1000) : 0;
}

function percentile(histogram, percentileValue) {
  const ns = histogram.percentile(percentileValue);
  return Number.isFinite(ns) ? Number((ns / 1e6).toFixed(3)) : 0;
}

function nextTurn() {
  return new Promise((resolve) => setImmediate(resolve));
}

function memorySnapshot() {
  const memory = process.memoryUsage();
  return Object.fromEntries(
    Object.entries(memory).map(([key, value]) => [key, Math.round(value / 1024)])
  );
}

async function benchmarkPureOperations({ iterations, blocks, yieldEvery }) {
  const schema = createDefaultEditorSchema();
  const sourceBlocks = Array.from({ length: blocks }, (_, index) => ({
    id: `block-${index}`,
    type: 'paragraph',
    children: [{ text: `Initial paragraph ${index}` }],
  }));
  let document = createEditorDocument({ id: 'benchmark-document', blocks: sourceBlocks }, schema);

  for (let index = 0; index < Math.min(iterations, 250); index++) {
    document = applyEditorOperationDetailed(document, {
      id: `warm-${index}`,
      type: 'update_block',
      baseVersion: document.version,
      blockId: 'block-0',
      patch: { children: [{ text: `Warm ${index}` }] },
    }, schema).document;
  }

  const startedAt = performance.now();
  for (let index = 0; index < iterations; index++) {
    document = applyEditorOperationDetailed(document, {
      id: `operation-${index}`,
      type: 'update_block',
      baseVersion: document.version,
      blockId: `block-${index % blocks}`,
      patch: { children: [{ text: `Value ${index}` }] },
    }, schema).document;
    if ((index + 1) % yieldEvery === 0) await nextTurn();
  }
  const elapsedMs = performance.now() - startedAt;

  return {
    name: 'pure_operation_pipeline',
    iterations,
    blocks,
    elapsedMs: Number(elapsedMs.toFixed(3)),
    operationsPerSecond: rate(iterations, elapsedMs),
    finalVersion: document.version,
  };
}

async function benchmarkEngine({ iterations, yieldEvery }) {
  const factory = new EditorFactory({ seed: 'benchmark' });
  try {
    let document = await factory.create({ id: 'engine-benchmark', text: 'Initial' });

    const startedAt = performance.now();
    for (let index = 0; index < iterations; index++) {
      const result = await factory.apply(document.id, factory.operation('update_block', {
        id: `engine-operation-${index}`,
        baseVersion: document.version,
        blockId: document.blocks[0].id,
        patch: { children: [{ text: `Engine ${index}` }] },
      }));
      document = result.document;
      if ((index + 1) % yieldEvery === 0) await nextTurn();
    }
    const elapsedMs = performance.now() - startedAt;

    return {
      name: 'enterprise_engine_memory_commit',
      iterations,
      elapsedMs: Number(elapsedMs.toFixed(3)),
      operationsPerSecond: rate(iterations, elapsedMs),
      finalVersion: document.version,
      historyRows: (await factory.history.listOperations(document.id, { ...factory.context(), limit: iterations + 1 })).length,
      outboxRows: factory.outbox?.events?.size ?? undefined,
    };
  } finally {
    await factory.close();
  }
}

async function benchmarkRendering({ iterations, blocks, yieldEvery }) {
  const schema = createDefaultEditorSchema();
  const renderer = new HtmlRenderer({ schema });
  const document = createEditorDocument({
    id: 'render-benchmark',
    title: 'Render benchmark',
    blocks: Array.from({ length: blocks }, (_, index) => ({
      id: `render-block-${index}`,
      type: index % 8 === 0 ? 'heading' : 'paragraph',
      attrs: index % 8 === 0 ? { level: 2 } : undefined,
      children: [{ text: `Rendered block ${index} with safe enterprise content.` }],
    })),
  }, schema);

  renderer.render(document);
  const startedAt = performance.now();
  let bytes = 0;
  for (let index = 0; index < iterations; index++) {
    bytes += Buffer.byteLength(renderer.render(document));
    if ((index + 1) % yieldEvery === 0) await nextTurn();
  }
  const elapsedMs = performance.now() - startedAt;

  return {
    name: 'html_rendering',
    iterations,
    blocks,
    elapsedMs: Number(elapsedMs.toFixed(3)),
    rendersPerSecond: rate(iterations, elapsedMs),
    renderedBytes: bytes,
  };
}

async function main() {
  const operationIterations = integer(process.env.EDITOR_BENCH_OPERATIONS, 5_000);
  const engineIterations = integer(process.env.EDITOR_BENCH_ENGINE, 1_000);
  const renderIterations = integer(process.env.EDITOR_BENCH_RENDERS, 1_000);
  const blocks = integer(process.env.EDITOR_BENCH_BLOCKS, 100);
  const yieldEvery = integer(process.env.EDITOR_BENCH_YIELD_EVERY, 32);

  const eventLoop = monitorEventLoopDelay({ resolution: 10 });
  eventLoop.enable();
  const memoryBeforeKb = memorySnapshot();
  await nextTurn();

  const results = [];
  results.push(await benchmarkPureOperations({ iterations: operationIterations, blocks, yieldEvery }));
  await nextTurn();
  results.push(await benchmarkEngine({ iterations: engineIterations, yieldEvery }));
  await nextTurn();
  results.push(await benchmarkRendering({ iterations: renderIterations, blocks, yieldEvery }));
  await new Promise((resolve) => setTimeout(resolve, 20));

  eventLoop.disable();
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    runtime: {
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      pid: process.pid,
    },
    configuration: {
      operationIterations,
      engineIterations,
      renderIterations,
      blocks,
      cooperativeYieldEvery: yieldEvery,
    },
    results,
    eventLoopDelayMs: {
      min: Number.isFinite(eventLoop.min) && eventLoop.min < Number.MAX_SAFE_INTEGER ? Number((eventLoop.min / 1e6).toFixed(3)) : 0,
      mean: Number.isFinite(eventLoop.mean) ? Number((eventLoop.mean / 1e6).toFixed(3)) : 0,
      p95: percentile(eventLoop, 95),
      p99: percentile(eventLoop, 99),
      max: Number((eventLoop.max / 1e6).toFixed(3)),
    },
    memoryBeforeKb,
    memoryAfterKb: memorySnapshot(),
  };

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`[rawnode-editor benchmark] ${error?.stack || error}\n`);
  process.exitCode = 1;
});
