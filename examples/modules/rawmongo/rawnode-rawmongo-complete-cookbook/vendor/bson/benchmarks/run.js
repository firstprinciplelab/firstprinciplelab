#!/usr/bin/env node
'use strict';

const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const process = require('node:process');
const BSON = require('..');
const legacy = require('../src/compat/v1');

function parseArgs(argv) {
  const options = Object.create(null);
  for (const argument of argv) {
    if (!argument.startsWith('--')) continue;
    const equals = argument.indexOf('=');
    options[argument.slice(2, equals < 0 ? undefined : equals)] =
      equals < 0 ? true : argument.slice(equals + 1);
  }
  return options;
}

function percentile(values, ratio) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.min(ordered.length - 1, Math.floor(ordered.length * ratio))] || 0;
}

function median(values) { return percentile(values, 0.5); }

function measure(name, iterations, operation, rounds = 5, options = {}) {
  const defaultWarmup = Math.min(10_000, Math.max(1_000, Math.floor(iterations / 10)));
  const warmup = Math.max(0, Math.floor(options.warmupOperations ?? defaultWarmup));
  for (let index = 0; index < warmup; index++) operation();

  const throughput = [];
  const durations = [];
  for (let round = 0; round < rounds; round++) {
    const started = performance.now();
    for (let index = 0; index < iterations; index++) operation();
    const durationMs = performance.now() - started;
    durations.push(durationMs);
    throughput.push(iterations / durationMs * 1_000);
  }

  return Object.freeze({
    name,
    iterations,
    rounds,
    medianDurationMs: median(durations),
    medianOperationsPerSecond: median(throughput),
    p10OperationsPerSecond: percentile(throughput, 0.1),
    p90OperationsPerSecond: percentile(throughput, 0.9),
  });
}

function makeFixtures() {
  const small = {
    _id: new BSON.ObjectId('64b9523b35795e90949872a1'),
    name: 'RawNode', active: true, count: 42,
  };
  const medium = {
    ...small,
    description: 'enterprise bson '.repeat(24),
    tags: Array.from({ length: 16 }, (_, index) => `tag-${index}`),
    metrics: Object.fromEntries(Array.from({ length: 24 }, (_, index) => [`metric_${index}`, index * 1.25])),
    nested: { one: { two: { three: { four: true } } } },
  };
  const large = {
    ...medium,
    rows: Array.from({ length: 300 }, (_, index) => ({
      index,
      id: new BSON.ObjectId(),
      value: `row-${index}-${'x'.repeat(80)}`,
      enabled: index % 2 === 0,
      vector: [index, index + 1, index + 2, index + 3],
    })),
  };
  return { small, medium, large };
}

function optionalOfficialBson() {
  try {
    const api = require('bson');
    return { name: `npm bson${api.BSON_MAJOR_VERSION ? ` v${api.BSON_MAJOR_VERSION}` : ''}`, api };
  } catch {
    return null;
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const baseIterations = Math.max(100, Number(options.iterations) || Number(process.env.BSON_BENCH_ITERATIONS) || 100_000);
  const rounds = Math.max(3, Number(options.rounds) || 5);
  const json = options.json === true;
  const fixtures = makeFixtures();
  const current = BSON.createBSON({ profile: 'compat' });
  const production = BSON.createBSON({ profile: 'production', toBSONAllowlist: [] });
  const official = optionalOfficialBson();
  const candidates = [
    { name: 'RawNode BSON 2 compat', api: current },
    { name: 'RawNode BSON 2 production', api: production },
    { name: 'RawNode BSON 1 frozen', api: legacy },
  ];
  if (official) candidates.push(official);

  const results = [];
  const encoded = new Map();
  for (const candidate of candidates) {
    for (const [size, document] of Object.entries(fixtures)) {
      const divisor = size === 'large' ? 100 : size === 'medium' ? 10 : 1;
      const iterations = Math.max(100, Math.floor(baseIterations / divisor));
      const bytes = candidate.api.serialize(document);
      encoded.set(`${candidate.name}:${size}`, bytes);
      results.push({
        candidate: candidate.name,
        scenario: `serialize-${size}`,
        ...measure(`${candidate.name}:serialize-${size}`, iterations, () => candidate.api.serialize(document), rounds),
        documentBytes: bytes.byteLength,
      });
      results.push({
        candidate: candidate.name,
        scenario: `deserialize-${size}`,
        ...measure(`${candidate.name}:deserialize-${size}`, iterations, () => candidate.api.deserialize(bytes), rounds),
        documentBytes: bytes.byteLength,
      });
      results.push({
        candidate: candidate.name,
        scenario: `size-${size}`,
        ...measure(`${candidate.name}:size-${size}`, iterations, () => candidate.api.calculateObjectSize(document), rounds),
        documentBytes: bytes.byteLength,
      });
    }
  }

  const directBytes = current.serialize(fixtures.medium);
  const target = Buffer.allocUnsafe(directBytes.byteLength + 64);
  const mediumIterations = Math.max(100, Math.floor(baseIterations / 10));
  results.push({
    candidate: 'RawNode BSON 2 compat',
    scenario: 'serialize-into-existing-buffer',
    ...measure('serialize-into-existing-buffer', mediumIterations, () => {
      current.serializeIntoBuffer(fixtures.medium, target, { index: 32 });
    }, rounds),
    documentBytes: directBytes.byteLength,
  });
  results.push({
    candidate: 'RawNode BSON 2 compat',
    scenario: 'serialize-leased-medium',
    ...measure('serialize-leased-medium', mediumIterations, () => {
      const lease = current.serializeLeased(fixtures.medium);
      lease.release();
    }, rounds),
    documentBytes: directBytes.byteLength,
  });
  results.push({
    candidate: 'RawNode BSON 2 compat',
    scenario: 'view-get-medium',
    ...measure('view-get-medium', mediumIterations, () => {
      const view = current.view(directBytes);
      view.getString('name');
      view.release();
    }, rounds),
    documentBytes: directBytes.byteLength,
  });

  const documents = Array.from({ length: 100 }, (_, index) => ({
    _id: new BSON.ObjectId(), index, value: `bulk-${index}-${'x'.repeat(120)}`,
  }));
  const rawmongo = new BSON.RawMongoBsonCodec(BSON.createBSON({ profile: 'rawmongo' }));
  const message = rawmongo.encodeOpMsg({ insert: 'bench', ordered: false, $db: 'bench' }, {
    identifier: 'documents', documents,
  });
  const rawmongoSummary = {
    documents: documents.length,
    segments: message.segments.length,
    messageBytes: message.byteLength,
    aggregateCopyAvoidedBytes: message.byteLength,
  };
  message.release();

  const rawmongoIterations = Math.max(20, Math.floor(baseIterations / 300));
  results.push({
    candidate: 'RawNode BSON 2 RawMongo',
    scenario: 'opmsg-segmented-100-documents',
    ...measure('opmsg-segmented-100-documents', rawmongoIterations, () => {
      const encodedMessage = rawmongo.encodeOpMsg(
        { insert: 'bench', ordered: false, $db: 'bench' },
        { identifier: 'documents', documents },
      );
      encodedMessage.release();
    }, rounds, { warmupOperations: Math.min(20, rawmongoIterations) }),
    documentBytes: rawmongoSummary.messageBytes,
  });
  results.push({
    candidate: 'RawNode BSON 2 RawMongo',
    scenario: 'opmsg-contiguous-100-documents',
    ...measure('opmsg-contiguous-100-documents', rawmongoIterations, () => {
      const encodedMessage = rawmongo.encodeOpMsg(
        { insert: 'bench', ordered: false, $db: 'bench' },
        { identifier: 'documents', documents },
      );
      encodedMessage.toBuffer();
      encodedMessage.release();
    }, rounds, { warmupOperations: Math.min(20, rawmongoIterations) }),
    documentBytes: rawmongoSummary.messageBytes,
  });

  const eventLoop = monitorEventLoopDelay({ resolution: 10 });
  eventLoop.enable();
  await new Promise((resolve) => setTimeout(resolve, 50));
  eventLoop.disable();

  const report = Object.freeze({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    node: process.version,
    platform: `${process.platform}-${process.arch}`,
    package: require('../package.json').version,
    officialBsonAvailable: Boolean(official),
    methodology: {
      warmupOperations: 'min(10000, max(1000, iterations / 10)); expensive OP_MSG scenarios use min(20, iterations)',
      rounds,
      reportedStatistic: 'median operations/second',
      note: 'Microbenchmarks are local and should be complemented by end-to-end RawMongo benchmarks on deployment hardware.',
    },
    rawmongo: rawmongoSummary,
    eventLoopDelayNanoseconds: {
      min: Number.isFinite(eventLoop.min) ? eventLoop.min : 0,
      max: Number.isFinite(eventLoop.max) ? eventLoop.max : 0,
      mean: Number.isFinite(eventLoop.mean) ? eventLoop.mean : 0,
      p99: Number.isFinite(eventLoop.percentile(99)) ? eventLoop.percentile(99) : 0,
    },
    results: Object.freeze(results),
  });

  await rawmongo.close();
  await current.close();
  await production.close();

  if (json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  console.log(`RawNode BSON ${report.package} benchmark (${report.node}, ${report.platform})`);
  console.log(`Official npm bson available: ${report.officialBsonAvailable ? 'yes' : 'no'}`);
  console.table(results.map((result) => ({
    candidate: result.candidate,
    scenario: result.scenario,
    'ops/sec median': Math.round(result.medianOperationsPerSecond),
    bytes: result.documentBytes,
  })));
  console.log('RawMongo segmented OP_MSG:', rawmongoSummary);
}

main().catch((error) => {
  process.stderr.write(`${error?.stack || error}\n`);
  process.exitCode = 1;
});
