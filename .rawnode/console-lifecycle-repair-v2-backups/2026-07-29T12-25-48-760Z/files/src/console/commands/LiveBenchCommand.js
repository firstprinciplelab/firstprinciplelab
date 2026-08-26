'use strict';

// src/console/commands/LiveBenchCommand.js

import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { Command } from '../Command.js';
import { parseFlags, flagOn, flagValue, parseJsonInput, parsePositiveInt, resolveLive } from './LiveCommandSupport.js';

async function loadLiveTestCase() {
  try {
    return (await import('#rawnode-live/src/testing/LiveTestCase.js')).LiveTestCase;
  } catch {
    return (await import('../../live/src/testing/LiveTestCase.js')).LiveTestCase;
  }
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

async function runPool(total, concurrency, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    while (true) {
      const index = next++;
      if (index >= total) return;
      await fn(index);
    }
  });
  await Promise.all(workers);
}

export class LiveBenchCommand extends Command {
  signature = 'live:bench {component} {action}';
  description = 'Benchmark the Live render/action loop without external dependencies.';

  async handle() {
    const flags = parseFlags();
    await resolveLive(this.app);
    const component = String(this.argument('component') || '').trim();
    const action = String(this.argument('action') || '').trim();
    if (!component || !action) throw new Error('Usage: raw live:bench {component} {action} [--iterations=1000] [--concurrency=16]');

    const iterations = parsePositiveInt(flagValue(flags, 'iterations', flagValue(flags, 'n', 1000)), 1000);
    const concurrency = parsePositiveInt(flagValue(flags, 'concurrency', flagValue(flags, 'c', 16)), 16);
    const props = parseJsonInput(flagValue(flags, 'props', '{}'), {});
    const params = parseJsonInput(flagValue(flags, 'params', '[]'), []);
    const LiveTestCase = await loadLiveTestCase();

    const latencies = [];
    const htmlBytes = [];
    let failures = 0;

    const h = monitorEventLoopDelay({ resolution: 20 });
    h.enable();
    const started = performance.now();

    await runPool(iterations, concurrency, async () => {
      const t0 = performance.now();
      try {
        const test = await LiveTestCase.mount(this.app, component, props);
        await test.call(action, params);
        if (!test.response) failures++;
        htmlBytes.push(Buffer.byteLength(test.html || ''));
      } catch {
        failures++;
      } finally {
        latencies.push(performance.now() - t0);
      }
    });

    const durationMs = performance.now() - started;
    h.disable();

    const result = {
      ok: failures === 0,
      component,
      action,
      iterations,
      concurrency,
      durationMs,
      actionsPerSecond: iterations / (durationMs / 1000),
      failures,
      latencyMs: {
        min: latencies.length ? Math.min(...latencies) : 0,
        p50: percentile(latencies, 50),
        p95: percentile(latencies, 95),
        p99: percentile(latencies, 99),
        max: latencies.length ? Math.max(...latencies) : 0,
      },
      htmlBytes: {
        avg: htmlBytes.length ? htmlBytes.reduce((a, b) => a + b, 0) / htmlBytes.length : 0,
        max: htmlBytes.length ? Math.max(...htmlBytes) : 0,
      },
      eventLoopDelayMs: {
        min: Number(h.min || 0) / 1e6,
        mean: Number(h.mean || 0) / 1e6,
        max: Number(h.max || 0) / 1e6,
        p99: Number(h.percentile?.(99) || 0) / 1e6,
      },
    };

    if (flagOn(flags, 'json')) return result;

    this.section('RawNode Live Bench');
    this.line(`${component}::${action} iterations=${iterations} concurrency=${concurrency}`);
    this.line(`Actions/sec: ${result.actionsPerSecond.toFixed(2)}`);
    this.line(`Latency: p50=${result.latencyMs.p50.toFixed(2)}ms p95=${result.latencyMs.p95.toFixed(2)}ms p99=${result.latencyMs.p99.toFixed(2)}ms`);
    this.line(`Event-loop delay p99: ${result.eventLoopDelayMs.p99.toFixed(2)}ms`);
    if (failures) {
      this.error(`Failures: ${failures}`);
      process.exitCode = 1;
    }
    return result;
  }
}

export default LiveBenchCommand;
