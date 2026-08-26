#!/usr/bin/env node
'use strict';

import { performance } from 'node:perf_hooks';
import { PaymentManager } from '../src/enterprise/PaymentManager.mjs';
import { FakePaymentProvider } from '../src/enterprise/providers/fake/FakePaymentProvider.mjs';

const { command, positional, flags } = parseArguments(process.argv.slice(2));

try {
  switch (command) {
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      break;

    case 'doctor':
    case 'payment:doctor':
      await withManager(async (manager) => {
        const result = await manager.doctor();
        print(result, flags);
        if (flags.strict === true && result.ok === false) process.exitCode = 2;
      });
      break;

    case 'health':
    case 'payment:health':
      await withManager(async (manager) => print(await manager.health(), flags));
      break;

    case 'providers':
    case 'payment:providers':
      await withManager(async (manager) => print({
        providers: manager.registry.list(),
        health: await manager.registry.health(),
      }, flags));
      break;

    case 'metrics':
    case 'payment:metrics':
      await withManager(async (manager) => print(
        flags.prometheus === true ? manager.prometheus() : manager.metrics.snapshot(),
        flags,
      ));
      break;

    case 'report':
    case 'payment:report':
      await withManager(async (manager) => print(await manager.reports.summary({
        provider: flags.provider,
        tenantId: flags.tenant,
        status: flags.status,
        operation: flags.operation,
        limit: numberFlag(flags.limit, 100_000),
      }), flags));
      break;

    case 'attempts':
    case 'payment:attempts':
      await withManager(async (manager) => print(await manager.reports.attempts({
        operationId: positional[0] || flags.operationId,
        provider: flags.provider,
        tenantId: flags.tenant,
        status: flags.status,
        limit: numberFlag(flags.limit, 100),
      }), flags));
      break;

    case 'ledger:verify':
    case 'payment:ledger:verify':
      await withManager(async (manager) => print(await manager.ledger.verify({
        tenantId: flags.tenant,
        operationId: flags.operationId,
        paymentId: flags.paymentId,
      }), flags));
      break;

    case 'outbox:flush':
    case 'payment:outbox:flush':
      await withManager(async (manager) => print(
        await manager.flushOutbox(numberFlag(positional[0] || flags.limit, 100)),
        flags,
      ));
      break;

    case 'webhooks:failed':
    case 'payment:webhooks:failed':
      await withManager(async (manager) => print(await manager.webhookInbox.list({
        status: 'failed',
        provider: flags.provider,
        tenantId: flags.tenant,
        limit: numberFlag(flags.limit, 100),
      }), flags));
      break;

    case 'webhooks:replay':
    case 'payment:webhooks:replay': {
      const provider = positional[0] || flags.provider;
      const eventId = positional[1] || flags.eventId;
      if (!provider || !eventId) throw new Error('webhooks:replay requires <provider> <eventId>.');
      await withManager(async (manager) => print(await manager.webhooks.replay(provider, eventId, {
        tenantId: flags.tenant,
        async: flags.async !== 'false' && flags.sync !== true,
      }), flags));
      break;
    }

    case 'reconcile':
    case 'payment:reconcile':
      await withManager(async (manager) => print(await manager.reconciliation.reconcile({
        provider: positional[0] || flags.provider,
        tenantId: flags.tenant,
        status: flags.status,
        limit: numberFlag(flags.limit, 10_000),
      }, {
        timeoutMs: numberFlag(flags.timeout, undefined),
      }), flags));
      break;

    case 'bench':
    case 'payment:bench':
      await runBenchmark(numberFlag(flags.iterations || positional[0], 10_000), flags);
      break;

    default:
      throw new Error(`Unknown payment command [${command}]. Run payment help for available commands.`);
  }
} catch (error) {
  process.stderr.write(`[rawnode-payment] ${error?.stack || error}\n`);
  process.exitCode = Number.isInteger(error?.exitCode) ? error.exitCode : 1;
}

async function withManager(callback) {
  const manager = new PaymentManager({}, { startOutbox: false });
  try { return await callback(manager); }
  finally { await manager.close({ force: true, flushOutbox: false }); }
}

async function runBenchmark(iterations, outputFlags) {
  const provider = new FakePaymentProvider();
  const manager = new PaymentManager({
    profile: 'strict',
    default: 'fake',
    providers: { fake: { enabled: true } },
    events: { persistOutbox: false },
    outbox: { enabled: false, autoStart: false },
  }, {
    providers: { fake: provider },
    startOutbox: false,
  });

  try {
    const startMemory = process.memoryUsage().heapUsed;
    const startCpu = process.cpuUsage();
    const start = performance.now();
    for (let index = 0; index < iterations; index++) {
      await manager.execute('payments.create', 'fake', { amount: 100, currency: 'USD' }, {
        idempotencyKey: `bench-${index}`,
      });
    }
    const durationMs = performance.now() - start;
    const cpu = process.cpuUsage(startCpu);
    print({
      iterations,
      durationMs,
      operationsPerSecond: Math.round(iterations / durationMs * 1_000),
      providerEffects: provider.count('payments.create'),
      cpuMs: (cpu.user + cpu.system) / 1_000,
      heapDeltaBytes: process.memoryUsage().heapUsed - startMemory,
      note: 'Measures RawNode payment orchestration against the in-process fake provider, not external network latency.',
    }, outputFlags);
  } finally {
    await manager.close({ force: true, flushOutbox: false });
  }
}

function parseArguments(values) {
  const flags = Object.create(null);
  const positional = [];
  let command = 'help';

  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    if (index === 0 && !value.startsWith('--')) {
      command = value;
      continue;
    }
    if (!value.startsWith('--')) {
      positional.push(value);
      continue;
    }
    const separator = value.indexOf('=');
    if (separator !== -1) {
      flags[value.slice(2, separator)] = value.slice(separator + 1);
      continue;
    }
    const name = value.slice(2);
    if (values[index + 1] && !values[index + 1].startsWith('--')) flags[name] = values[++index];
    else flags[name] = true;
  }

  return { command, positional, flags };
}

function numberFlag(value, fallback) {
  if (value == null || value === '') return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function print(value, outputFlags) {
  if (typeof value === 'string' && outputFlags.json !== true) {
    process.stdout.write(value.endsWith('\n') ? value : `${value}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function printHelp() {
  process.stdout.write(`RawNode Payment CLI\n\nCommands:\n  doctor [--strict] [--json]\n  health [--json]\n  providers [--json]\n  metrics [--prometheus]\n  report [--provider name] [--tenant id] [--status status]\n  attempts [operationId] [--provider name] [--status status]\n  ledger:verify [--tenant id] [--operationId id]\n  outbox:flush [limit]\n  webhooks:failed [--provider name]\n  webhooks:replay <provider> <eventId> [--sync]\n  reconcile [provider] [--tenant id]\n  bench [iterations] [--iterations 10000] [--json]\n`);
}
