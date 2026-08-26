'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { RawNodeHarness } from '../harness/RawNodeHarness.mjs';

const require = createRequire(import.meta.url);

function isClass(value) {
  if (typeof value !== 'function') return false;
  return /^class\s/.test(Function.prototype.toString.call(value));
}

async function importModule(specifier, rootDir) {
  const value = String(specifier);
  const absolute = value.startsWith('.') || path.isAbsolute(value) ? path.resolve(rootDir, value) : null;
  if (absolute?.endsWith('.cjs')) return require(absolute);
  const target = absolute ? pathToFileURL(absolute).href : value;
  return import(target);
}

async function resolveExport(descriptor, rootDir, defaults = {}) {
  if (typeof descriptor === 'function') return { value: descriptor, options: defaults.options || {} };
  if (descriptor && typeof descriptor === 'object' && typeof descriptor.factory === 'function') {
    return { value: descriptor.factory, options: descriptor.options || {} };
  }
  const normalized = typeof descriptor === 'string' ? { module: descriptor } : descriptor || {};
  if (!normalized.module) throw new TypeError('Configured fixture/application descriptors require a module path.');
  const module = await importModule(normalized.module, rootDir);
  const exportName = normalized.export || normalized.exportName || 'default';
  const value = exportName === 'default'
    ? (module.default ?? module.factory ?? module.createApplication ?? module)
    : module[exportName];
  if (value == null) throw new Error(`Module '${normalized.module}' does not export '${exportName}'.`);
  return { value, options: normalized.options || defaults.options || {} };
}

export async function registerConfiguredFixtures(registry, configuration) {
  const entries = Object.entries(configuration.fixtures || {});
  for (const [name, descriptor] of entries) {
    const normalized = typeof descriptor === 'string' || typeof descriptor === 'function'
      ? { module: typeof descriptor === 'string' ? descriptor : undefined, factory: typeof descriptor === 'function' ? descriptor : undefined }
      : descriptor || {};
    const resolved = await resolveExport(normalized, configuration.rootDir);
    if (typeof resolved.value !== 'function') throw new TypeError(`Configured fixture '${name}' must resolve to a function.`);
    registry.fixture(name, (context) => resolved.value(context, resolved.options), {
      scope: normalized.scope || 'test',
      timeout: normalized.timeout,
      dependencies: normalized.dependencies || normalized.deps,
      automatic: normalized.automatic ?? normalized.auto,
      override: normalized.override,
    });
  }
}

async function instantiateApplication(factory, context, options) {
  if (isClass(factory)) return new factory(options, context);
  if (typeof factory === 'function') return factory({ ...context, options });
  return factory;
}

export async function registerRawNodeFixtures(registry, configuration) {
  const rawnode = configuration.rawnode || {};
  if (rawnode.enabled !== true || !rawnode.application) return;

  const resolved = await resolveExport(rawnode.application, configuration.rootDir, { options: rawnode.options || {} });
  const scope = rawnode.scope || 'file';

  registry.fixture('rawnode', async (context) => {
    const application = await instantiateApplication(resolved.value, context, resolved.options);
    const harness = application instanceof RawNodeHarness ? application : new RawNodeHarness(application, rawnode.harness || {});
    await harness.boot();
    return { value: harness, dispose: () => harness.close() };
  }, { scope, timeout: rawnode.timeout, override: true });

  registry.fixture('app', ({ fixtures }) => fixtures.rawnode.app, {
    scope,
    dependencies: ['rawnode'],
    override: true,
  });

  const bindings = {
    container: 'container',
    db: 'db',
    database: 'db',
    redis: 'redis',
    cache: 'cache',
    auth: 'auth',
    session: 'session',
    mailer: 'mailer',
    events: 'events',
    view: 'view',
    logger: 'logger',
  };
  for (const [fixtureName, binding] of Object.entries(bindings)) {
    registry.fixture(fixtureName, ({ fixtures }) => fixtures.rawnode.resolve(binding), {
      scope,
      dependencies: ['rawnode'],
      override: true,
    });
  }

  for (const protocol of ['http', 'tcp', 'udp']) {
    registry.fixture(protocol, async ({ fixtures }) => {
      const harness = await fixtures.rawnode[protocol]();
      return { value: harness, dispose: () => harness.close() };
    }, { scope: 'test', dependencies: ['rawnode'], override: true });
  }

  registry.fixture('websocket', ({ fixtures }) => (url, options = {}) => fixtures.rawnode.websocket(url, options), {
    scope: 'test',
    dependencies: ['rawnode'],
    override: true,
  });
}
