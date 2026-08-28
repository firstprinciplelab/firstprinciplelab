'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import RawNodeServiceResolver from './RawNodeServiceResolver.js';

function selectFunction(moduleNamespace, candidates) {
  for (const name of candidates) {
    if (typeof moduleNamespace?.[name] === 'function') return moduleNamespace[name];
  }
  return null;
}

async function importModule(specifier, root) {
  if (!specifier) return null;

  if (/^(file:|node:|data:)/.test(specifier)) return import(specifier);

  const resolved = path.isAbsolute(specifier)
    ? specifier
    : path.resolve(root, specifier);

  return import(pathToFileURL(resolved).href);
}

async function materialize(value, input) {
  if (typeof value === 'function') return value(input);
  return value;
}

export async function loadCommissioningContext({
  root = process.cwd(),
  contextModule = process.env.FPL_IDENTITY_CONTEXT_MODULE || './bootstrap/institutional-context.js',
  resolver = new RawNodeServiceResolver(),
  boot = true,
} = {}) {
  const namespace = await importModule(contextModule, root);
  if (!namespace) {
    throw new Error('FPL_IDENTITY_CONTEXT_MODULE is required for institutional commissioning.');
  }

  const factory = selectFunction(namespace, [
    'createInstitutionalContext',
    'institutionalContext',
    'context',
    'default',
  ]);

  const exported = factory
    ? await factory({ root, commissioning: true })
    : namespace.context || namespace.default || namespace;

  const context = await materialize(exported, { root, commissioning: true });

  if (!context || typeof context !== 'object') {
    throw new TypeError('Institutional context module did not return an object.');
  }

  const services = await resolver.resolveAll(context, [
    'database',
    'hash',
    'session',
    'auth',
    'access',
    'security',
    'events',
    'logger',
  ]);

  let runtime = context.runtime || context.institutionalRuntime || null;

  if (boot && !runtime) {
    const bootstrapNamespace = await importModule('./bootstrap/institutional.js', root);
    const bootstrap = selectFunction(bootstrapNamespace, [
      'bootFirstPrincipleLabInstitutional',
      'bootInstitutionalRuntime',
      'bootInstitutional',
      'default',
    ]);

    if (bootstrap) {
      runtime = await bootstrap({
        ...context,
        database: context.database || services.database.service,
        hash: context.hash || services.hash.service,
        session: context.session || services.session.service,
        auth: context.auth || services.auth.service,
        access: context.access || services.access.service,
        security: context.security || services.security.service,
        events: context.events || services.events.service,
        logger: context.logger || services.logger.service,
      });
    }
  }

  return Object.freeze({
    root: path.resolve(root),
    context,
    services,
    runtime,
    resolver,
  });
}

export default loadCommissioningContext;
