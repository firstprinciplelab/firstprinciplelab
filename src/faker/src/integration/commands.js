'use strict';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}

function writeJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function positiveInt(value, fallback, max = 100_000_000) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(max, Math.trunc(number)));
}

export class FakerDoctorCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'faker:doctor';
    this.description = 'Diagnose RawNode Faker configuration, datasets, registries, streams, and determinism.';
  }

  async handle() {
    const result = safeResolve(this.app, 'faker')?.doctor?.() || { ok: false, status: 'missing' };
    writeJson(result);
    return result.ok ? 0 : 1;
  }
}

export class FakerPreviewCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'faker:preview';
    this.description = 'Preview deterministic records from a path, schema, or factory.';
  }

  async handle(options = {}) {
    const faker = safeResolve(this.app, 'faker');
    if (!faker) throw new Error('[faker:preview] faker service is not bound.');
    const source = options.source || options.generator || options.name || 'profile.user';
    const count = positiveInt(options.count, 5, 10_000);
    const rows = [];
    for await (const record of faker.stream(source, { count, signal: options.signal })) rows.push(record);
    writeJson(rows);
    return rows;
  }
}

export class FakerScenarioCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'faker:scenario';
    this.description = 'Run a registered coherent synthetic-data scenario.';
  }

  async handle(options = {}) {
    const faker = safeResolve(this.app, 'faker');
    if (!faker) throw new Error('[faker:scenario] faker service is not bound.');
    const name = options.name || options.scenario;
    if (!name) throw new Error('[faker:scenario] scenario name is required.');
    const result = await faker.scenario.run(name, options.options || options);
    writeJson(result);
    return result;
  }
}

export class FakerSeedCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'faker:seed';
    this.description = 'Persist a registered factory through bounded RawMongo-aware chunks.';
  }

  async handle(options = {}) {
    const faker = safeResolve(this.app, 'faker');
    if (!faker) throw new Error('[faker:seed] faker service is not bound.');
    const name = options.factory || options.name;
    if (!name) throw new Error('[faker:seed] factory name is required.');
    const factory = faker.factory.get(name);
    const result = await factory.createChunked({
      count: positiveInt(options.count, 100, 100_000_000),
      chunkSize: positiveInt(options.chunkSize ?? options.chunk, 1_000, 1_000_000),
      collect: options.collect === true,
      overrides: options.overrides || {},
      signal: options.signal,
      onProgress: options.onProgress,
    });
    writeJson({ ...result, records: result.records ? `[${result.records.length} records]` : null });
    return result;
  }
}

export class FakerExportCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'faker:export';
    this.description = 'Stream synthetic records to JSONL, JSON, or CSV without collecting them in memory.';
  }

  async handle(options = {}) {
    const faker = safeResolve(this.app, 'faker');
    if (!faker) throw new Error('[faker:export] faker service is not bound.');
    const source = options.source || options.generator || options.name || 'profile.user';
    const path = options.path || options.output;
    if (!path && !options.writable) throw new Error('[faker:export] path or writable is required.');
    const result = await faker.export(source, {
      ...options,
      path,
      count: positiveInt(options.count, 100, 100_000_000),
      format: options.format || 'jsonl',
    });
    writeJson(result);
    return result;
  }
}

export class FakerMetricsCommand {
  constructor(app) {
    this.app = app;
    this.signature = 'faker:metrics';
    this.description = 'Print RawNode Faker metrics as JSON or Prometheus text.';
  }

  async handle(options = {}) {
    const metrics = safeResolve(this.app, 'faker.metrics');
    const output = options.prometheus === true
      ? metrics?.prometheus?.() || ''
      : metrics?.snapshot?.() || {};
    if (typeof output === 'string') process.stdout.write(output);
    else writeJson(output);
    return output;
  }
}

export default {
  FakerDoctorCommand,
  FakerPreviewCommand,
  FakerScenarioCommand,
  FakerSeedCommand,
  FakerExportCommand,
  FakerMetricsCommand,
};
