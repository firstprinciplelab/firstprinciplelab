'use strict';

import process from 'node:process';
import { mkdir, access, writeFile } from 'node:fs/promises';
import { dirname, resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { createFaker } from '../core/Faker.js';
import { FakerFactory } from '../factory/Factory.js';
import { FakerSchema } from '../schema/Schema.js';

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const index = arg.indexOf('=');
    if (index !== -1) {
      options[arg.slice(2, index)] = arg.slice(index + 1);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      options[key] = next;
      i++;
    } else options[key] = true;
  }
  return { positional, options };
}

function asInt(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(n)));
}

function asBool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on', 'enabled'].includes(String(value).toLowerCase());
}

function json(value, pretty = true) {
  return JSON.stringify(value, (_key, item) => {
    if (item instanceof Date) return item.toISOString();
    if (typeof item === 'bigint') return item.toString();
    return item;
  }, pretty ? 2 : 0);
}

function writeJson(value, pretty = true) {
  process.stdout.write(`${json(value, pretty)}\n`);
}

async function loadModule(file, exportName = undefined) {
  const path = resolve(process.cwd(), file);
  const mod = await import(`${pathToFileURL(path).href}?rn=${Date.now()}`);
  if (exportName) return mod[exportName];
  return mod.default ?? mod.factory ?? mod.schema ?? mod;
}

function makeFaker(options) {
  return createFaker({
    locale: options.locale || process.env.FAKER_LOCALE || 'en',
    seed: options.seed ?? process.env.FAKER_SEED,
    mode: options.mode || (options.seed !== undefined || process.env.FAKER_SEED ? 'deterministic' : 'secure'),
    safety: { allowSensitive: asBool(options['allow-sensitive'], false) },
  });
}

async function resolveSource(faker, name, options) {
  if (options.module) {
    const loaded = await loadModule(options.module, options.export);
    if (loaded instanceof FakerFactory || loaded instanceof FakerSchema) return loaded;
    if (typeof loaded === 'function') {
      const value = loaded.length ? loaded(faker) : loaded();
      return await value;
    }
    return loaded;
  }
  if (faker.factory.has(name)) return faker.factory.get(name);
  if (faker.schema.has(name)) return faker.schema.get(name);
  return name;
}

async function preview(faker, args, options) {
  const name = args[0] || 'profile.user';
  const count = asInt(options.count, 1, 1, 10_000);
  const source = await resolveSource(faker, name, options);
  const result = count === 1
    ? await faker.generateAsync(source, { args: [] })
    : await faker.many(count, source);
  writeJson(result, options.compact !== true);
}

async function exportCommand(faker, args, options) {
  const name = args[0] || 'profile.user';
  const count = asInt(options.count, 100, 1, 100_000_000);
  const format = String(options.format || 'jsonl').toLowerCase();
  const output = options.out || options.output || `storage/faker/${name.replace(/[^a-z0-9]+/gi, '-')}.${format === 'ndjson' ? 'jsonl' : format}`;
  const source = await resolveSource(faker, name, options);
  const result = await faker.export(source, {
    count,
    format,
    path: output,
    pretty: options.pretty === true,
    headers: options.headers ? String(options.headers).split(',').map((item) => item.trim()) : undefined,
  });
  writeJson({ ok: true, ...result });
}

async function bench(faker, _args, options) {
  const count = asInt(options.count, 100_000, 1, 100_000_000);
  const sourceName = options.source || 'profile.user';
  const source = await resolveSource(faker, sourceName, options);
  const started = performance.now();
  let generated = 0;
  for await (const _value of faker.iterate(count, source, { maxPerSlice: 10_000, budgetMs: 8 })) generated++;
  const elapsedMs = performance.now() - started;
  writeJson({
    source: sourceName,
    count: generated,
    elapsedMs,
    recordsPerSecond: Math.round(generated / (elapsedMs / 1_000)),
    mode: faker.randomEngine.mode,
    locale: faker.locale,
    memory: process.memoryUsage(),
  });
}

async function makeFactory(_faker, args, options) {
  const name = args[0];
  if (!name) throw new Error('make:factory requires a name.');
  const className = name.endsWith('Factory') ? name : `${name}Factory`;
  const path = resolve(process.cwd(), options.path || `database/factories/${className}.js`);
  await mkdir(dirname(path), { recursive: true });
  try {
    await access(path);
    if (options.force !== true) throw new Error(`${path} already exists. Use --force to replace it.`);
  } catch (error) {
    if (error.code !== 'ENOENT' && !String(error.message).includes('already exists')) throw error;
    if (String(error.message).includes('already exists')) throw error;
  }
  const model = className.replace(/Factory$/, '');
  const payload = `import { defineFactory } from '#faker';\n\nexport default defineFactory('${model}', ({ faker }) => ({\n  id: faker.uuid(),\n  name: faker.name.fullName(),\n  email: faker.internet.email(),\n  createdAt: faker.date.past({ years: 2 }),\n}));\n`;
  await writeFile(path, payload, 'utf8');
  writeJson({ ok: true, path });
}

async function makeSchema(_faker, args, options) {
  const name = args[0];
  if (!name) throw new Error('make:schema requires a name.');
  const className = name.endsWith('Schema') ? name : `${name}Schema`;
  const path = resolve(process.cwd(), options.path || `app/Faker/Schemas/${className}.js`);
  await mkdir(dirname(path), { recursive: true });
  try {
    await access(path);
    if (options.force !== true) throw new Error(`${path} already exists. Use --force to replace it.`);
  } catch (error) {
    if (error.code !== 'ENOENT' && !String(error.message).includes('already exists')) throw error;
    if (String(error.message).includes('already exists')) throw error;
  }
  const schemaName = className.replace(/Schema$/, '');
  const payload = `import { defineSchema, field } from '#faker/schema';\n\nexport default defineSchema('${schemaName}', {\n  id: field.uuid(),\n  name: field.string(({ faker }) => faker.name.fullName()),\n  email: field.email(({ faker }) => faker.internet.email()).unique(),\n});\n`;
  await writeFile(path, payload, 'utf8');
  writeJson({ ok: true, path });
}

async function seed(faker, args, options) {
  const file = args[0] || options.module;
  if (!file) throw new Error('seed requires a factory module path.');
  const loaded = await loadModule(file, options.export);
  const factory = loaded instanceof FakerFactory ? loaded : typeof loaded === 'function' ? await loaded(faker) : loaded;
  if (!(factory instanceof FakerFactory)) throw new Error('Seed module must export a FakerFactory or a function returning one.');

  const count = asInt(options.count, 100, 1, 100_000_000);
  const chunkSize = asInt(options['chunk-size'] ?? options.chunkSize ?? options.chunk, 1_000, 1, 1_000_000);
  const dryRun = asBool(options.dry ?? options['dry-run'], false);

  if (dryRun) {
    let generated = 0;
    for await (const _record of factory.stream({ count, budgetMs: 4, maxPerSlice: chunkSize })) generated++;
    writeJson({ ok: true, count: generated, chunks: Math.ceil(generated / chunkSize), dryRun: true });
    return;
  }

  const result = await factory.createChunked({ count, chunkSize, collect: false });
  writeJson({
    ok: true,
    count: result.count,
    chunks: result.chunks,
    elapsedMs: result.elapsedMs,
    dryRun: false,
  });
}

async function scenario(faker, args, options) {
  const name = args[0];
  if (!name) throw new Error('scenario requires a scenario name.');
  const result = await faker.scenario.run(name, options);
  writeJson(result);
}

function printHelp() {
  process.stdout.write(`RawNode Faker 2 — Synthetic Data Engine\n\nUsage:\n  rawnode-faker <command> [arguments] [--options]\n\nCommands:\n  preview [path|factory|schema]   Preview generated records\n  export [path]                  Stream JSONL, JSON, or CSV to disk\n  scenario <name>                Run a coherent built-in/custom scenario\n  seed <factory-module>          Persist factory records\n  make:factory <name>            Generate a factory source file\n  make:schema <name>             Generate a schema source file\n  locales                        List locale packs\n  domains                        List generator domains\n  factories                      List registered factories\n  schemas                        List registered schemas\n  scenarios                      List registered scenarios\n  doctor                         Validate engine configuration\n  metrics                        Print a metrics snapshot\n  bench                          Run a generation throughput benchmark\n\nCommon options:\n  --count=100 --seed=demo --locale=en --mode=deterministic\n  --module=./path.js --export=namedExport --compact\n  seed: --chunk-size=1000 --dry-run\n`);
}

export async function runCli(argv = process.argv.slice(2)) {
  const { positional, options } = parseArgs(argv);
  const command = positional.shift() || 'help';
  if (['help', '--help', '-h'].includes(command)) return printHelp();
  const faker = makeFaker(options);

  try {
    switch (command) {
      case 'preview':
      case 'faker:preview': await preview(faker, positional, options); break;
      case 'export':
      case 'faker:export': await exportCommand(faker, positional, options); break;
      case 'bench':
      case 'faker:bench': await bench(faker, positional, options); break;
      case 'doctor':
      case 'faker:doctor': writeJson(faker.doctor()); break;
      case 'locales':
      case 'faker:locales': writeJson(faker.datasets.locales().map((locale) => faker.datasets.describe(locale))); break;
      case 'domains': writeJson(Array.from(faker._domains.keys()).sort()); break;
      case 'factories': writeJson(faker.factory.list()); break;
      case 'schemas': writeJson(faker.schema.list()); break;
      case 'scenarios': writeJson(faker.scenario.list()); break;
      case 'metrics': writeJson(faker.metrics.snapshot()); break;
      case 'scenario':
      case 'faker:scenario': await scenario(faker, positional, options); break;
      case 'make:factory':
      case 'faker:make-factory': await makeFactory(faker, positional, options); break;
      case 'make:schema':
      case 'faker:make-schema': await makeSchema(faker, positional, options); break;
      case 'seed':
      case 'faker:seed': await seed(faker, positional, options); break;
      default: throw new Error(`Unknown command "${command}".`);
    }
  } finally {
    faker.close();
  }
}
