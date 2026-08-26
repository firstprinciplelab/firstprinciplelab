'use strict';

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

class BaseHelperCommand {
  constructor(app, runtime) { this.app = app; this.runtime = runtime; }
  argument(input, name, fallback = null) {
    if (typeof input === 'string') return input;
    return input?.arguments?.[name]
      ?? input?.args?.[name]
      ?? input?.input?.arguments?.[name]
      ?? input?.[name]
      ?? fallback;
  }
  option(input, name, fallback = undefined) {
    return input?.options?.[name]
      ?? input?.input?.options?.[name]
      ?? input?.[name]
      ?? fallback;
  }
}

export class HelperListCommand extends BaseHelperCommand {
  signature = 'helper:list {--owner=} {--kind=} {--scope=} {--target=} {--tag=} {--json}';
  description = 'List registered RawNode helpers, owners, scopes, contracts, and exposure targets.';
  handle(input = {}) {
    const filters = {
      owner: this.option(input, 'owner'),
      kind: this.option(input, 'kind'),
      scope: this.option(input, 'scope'),
      target: this.option(input, 'target'),
      tag: this.option(input, 'tag'),
    };
    const helpers = this.runtime.registry.list(filters).map((definition) => ({
      name: definition.name,
      aliases: [...definition.aliases],
      owner: definition.owner,
      kind: definition.kind,
      scope: definition.scope,
      async: definition.async,
      targets: [...definition.targets],
      capabilities: [...definition.capabilities],
      tags: [...definition.tags],
    }));
    return Object.freeze({ ok: true, count: helpers.length, filters, helpers: Object.freeze(helpers) });
  }
}

export class HelperShowCommand extends BaseHelperCommand {
  signature = 'helper:show {name}';
  description = 'Show the complete contract for one RawNode helper.';
  handle(input = {}) {
    const name = this.argument(input, 'name');
    const definition = this.runtime.definition(name);
    const slot = this.runtime.ensureCompiled().slot(definition.name);
    return Object.freeze({
      ok: true,
      slot,
      definition: definition.toJSON(),
      exposed: Object.freeze(Object.fromEntries(
        ['server', 'view', 'browser', 'worker', 'console'].map((target) => [
          target,
          this.runtime.policy.allowsExposure(definition, target),
        ]),
      )),
    });
  }
}

export class HelperDoctorCommand extends BaseHelperCommand {
  signature = 'helper:doctor {--capabilities}';
  description = 'Inspect helper collisions, dependencies, capabilities, exposure, compilation, and health.';
  handle(input = {}) {
    return this.runtime.inspect({ requireCapabilities: this.option(input, 'capabilities', false) === true });
  }
}

export class HelperGraphCommand extends BaseHelperCommand {
  signature = 'helper:graph {--owner=}';
  description = 'Build the RawNode helper dependency and ownership graph.';
  handle(input = {}) {
    const definitions = this.runtime.registry.list({ owner: this.option(input, 'owner') });
    const nodes = definitions.map((entry) => ({ id: entry.name, owner: entry.owner, kind: entry.kind, scope: entry.scope }));
    const edges = definitions.flatMap((entry) => entry.dependencies.map((dependency) => ({ from: dependency, to: entry.name })));
    const owners = Object.fromEntries([...this.runtime.registry.owners].map(([owner, names]) => [owner, [...names].sort()]));
    return Object.freeze({ ok: true, nodes: Object.freeze(nodes), edges: Object.freeze(edges), owners: Object.freeze(owners) });
  }
}

export class HelperManifestCommand extends BaseHelperCommand {
  signature = 'helper:manifest {action=verify} {--write} {--compare} {--required}';
  description = 'Build, write, inspect, or verify the production helper manifest.';
  async handle(input = {}) {
    const action = String(this.argument(input, 'action', this.option(input, 'action', 'verify')) || 'verify');
    if (action === 'build') {
      const manifest = this.runtime.manifestManager.build();
      return this.option(input, 'write', false) ? await this.runtime.manifestManager.write(manifest) : manifest;
    }
    if (action === 'write') return await this.runtime.manifestManager.write();
    if (action === 'show') return await this.runtime.manifestManager.load();
    if (action === 'verify') return await this.runtime.manifestManager.verify({
      required: this.option(input, 'required', false) === true,
      compareCurrent: this.option(input, 'compare', false) === true,
    });
    throw new TypeError(`Unsupported helper manifest action '${action}'.`);
  }
}

export class HelperBenchCommand extends BaseHelperCommand {
  signature = 'helper:bench {--iterations=100000} {--helper=filled}';
  description = 'Run the built-in direct-versus-compiled helper microbenchmark.';
  handle(input = {}) {
    const iterations = Math.max(1, Number(this.option(input, 'iterations', 100_000)) || 100_000);
    const name = String(this.option(input, 'helper', 'filled'));
    const definition = this.runtime.definition(name);
    if (definition.async) throw new TypeError('helper:bench currently benchmarks synchronous helpers only.');
    const entry = this.runtime.ensureCompiled().get(name);
    const execution = Object.freeze({ runtime: this.runtime, app: this.app, context: null, definition, signal: null, deadlineAt: null });
    const inputValue = benchmarkInput(name);

    // Warm both call sites and the JIT before recording.
    for (let index = 0; index < Math.min(iterations, 10_000); index++) {
      entry.handler(execution, inputValue);
      this.runtime.invoke(name, inputValue);
    }

    let started = performance.now();
    for (let index = 0; index < iterations; index++) entry.handler(execution, inputValue);
    const directMs = performance.now() - started;
    started = performance.now();
    for (let index = 0; index < iterations; index++) this.runtime.invoke(name, inputValue);
    const runtimeMs = performance.now() - started;
    return Object.freeze({
      ok: true,
      helper: name,
      iterations,
      direct: Object.freeze({ durationMs: directMs, operationsPerSecond: iterations / (directMs / 1_000) }),
      compiledRuntime: Object.freeze({ durationMs: runtimeMs, operationsPerSecond: iterations / (runtimeMs / 1_000) }),
      overheadNanoseconds: ((runtimeMs - directMs) * 1_000_000) / iterations,
    });
  }
}

export class MakeHelperCommand extends BaseHelperCommand {
  signature = 'make:helper {name} {--owner=application} {--async} {--force}';
  description = 'Generate a metadata-rich application helper contributor.';
  async handle(input = {}) {
    const requested = String(this.argument(input, 'name', '') || '').trim();
    if (!requested) throw new TypeError('make:helper requires a name.');
    const className = `${studly(requested.replace(/Helper$/i, ''))}Helper`;
    const file = path.resolve(this.app?.rootPath || process.cwd(), 'app/Helpers', `${className}.js`);
    await mkdir(path.dirname(file), { recursive: true });
    const payload = template({
      className,
      helperName: kebab(requested.replace(/Helper$/i, '')),
      owner: String(this.option(input, 'owner', 'application')),
      async: this.option(input, 'async', false) === true,
    });
    try {
      await writeFile(file, payload, { flag: this.option(input, 'force', false) ? 'w' : 'wx', mode: 0o644 });
    } catch (error) {
      if (error?.code === 'EEXIST') throw Object.assign(new Error(`Helper file already exists: ${file}`), { code: 'HELPER_FILE_EXISTS' });
      throw error;
    }
    return Object.freeze({ ok: true, file, className });
  }
}

export function createHelperCommandInstances(app, runtime) {
  return Object.freeze([
    new HelperListCommand(app, runtime),
    new HelperShowCommand(app, runtime),
    new HelperDoctorCommand(app, runtime),
    new HelperGraphCommand(app, runtime),
    new HelperManifestCommand(app, runtime),
    new HelperBenchCommand(app, runtime),
    new MakeHelperCommand(app, runtime),
  ]);
}

function benchmarkInput(name) {
  if (name === 'blank' || name === 'filled') return 'rawnode';
  if (name === 'slug') return 'RawNode Helper Fabric';
  if (name === 'dataGet') return { a: { b: 1 } };
  return 'rawnode';
}
function studly(value) { return String(value).split(/[^A-Za-z0-9]+/).filter(Boolean).map((part) => part[0]?.toUpperCase() + part.slice(1)).join('') || 'Application'; }
function kebab(value) { return String(value).replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'application'; }
function template({ className, helperName, owner, async: asyncHelper }) {
  return `'use strict';\n\nimport { HelperContributor } from '#src/helpers/core/HelperContributor.js';\n\nexport default class ${className} extends HelperContributor {\n  static owner = '${owner}';\n\n  definitions() {\n    return [\n      this.define('${helperName}', ${asyncHelper ? 'async ' : ''}(_execution, value) => {\n        return value;\n      }, {\n        kind: '${asyncHelper ? 'operation' : 'pure'}',\n        scope: '${asyncHelper ? 'invocation' : 'global'}',\n        async: ${asyncHelper},\n        targets: ['server', 'view'],\n        description: '${className} application helper.',\n      }),\n    ];\n  }\n}\n`;
}
