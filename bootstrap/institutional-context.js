'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import RawNodeServiceResolver from '../app/Identity/Commissioning/RawNodeServiceResolver.js';

function selectExport(namespace, preferred) {
  if (preferred && namespace?.[preferred] !== undefined) return namespace[preferred];

  for (const name of ['app', 'application', 'createApplication', 'bootstrap', 'default']) {
    if (namespace?.[name] !== undefined) return namespace[name];
  }

  return namespace;
}

async function materialize(value, input) {
  let current = value;
  if (typeof current === 'function') current = await current(input);
  if (current && typeof current.then === 'function') current = await current;
  return current;
}

export default async function createInstitutionalContext({
  root = process.cwd(),
  commissioning = false,
} = {}) {
  const specifier = process.env.FPL_APPLICATION_MODULE;

  if (!specifier) {
    throw new Error(
      'FPL_APPLICATION_MODULE must point to the application bootstrap/context module.',
    );
  }

  const resolved = /^(file:|node:|data:)/.test(specifier)
    ? specifier
    : pathToFileURL(path.isAbsolute(specifier) ? specifier : path.resolve(root, specifier)).href;

  const namespace = await import(resolved);
  const selected = selectExport(namespace, process.env.FPL_APPLICATION_EXPORT || '');
  const app = await materialize(selected, { root, commissioning });

  if (!app || (typeof app !== 'object' && typeof app !== 'function')) {
    throw new TypeError('FPL_APPLICATION_MODULE did not resolve a RawNode application object.');
  }

  const resolver = new RawNodeServiceResolver();
  const bindings = await resolver.resolveAll(
    { app, application: app, container: app.container },
    ['database', 'hash', 'session', 'auth', 'access', 'security', 'events', 'logger'],
  );

  return {
    app,
    application: app,
    database: bindings.database.service,
    hash: bindings.hash.service,
    session: bindings.session.service,
    auth: bindings.auth.service,
    access: bindings.access.service,
    security: bindings.security.service,
    events: bindings.events.service,
    logger: bindings.logger.service,
    services: Object.fromEntries(
      Object.entries(bindings).map(([name, binding]) => [name, binding.service]),
    ),
  };
}

export { createInstitutionalContext };
