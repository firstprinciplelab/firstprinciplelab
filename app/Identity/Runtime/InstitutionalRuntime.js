'use strict';

import defaultConfig from '../../../config/institutional.js';
import MemoryIdentityRepository from '../Persistence/MemoryIdentityRepository.js';
import RawMongoIdentityRepository from '../Persistence/RawMongoIdentityRepository.js';
import RawNodeHashBridge from '../Adapters/RawNodeHashBridge.js';
import RawNodeSessionBridge from '../Adapters/RawNodeSessionBridge.js';
import RawNodeAuthBridge from '../Adapters/RawNodeAuthBridge.js';
import RawNodeAccessBridge from '../Adapters/RawNodeAccessBridge.js';
import InstitutionalAuditService from '../Services/InstitutionalAuditService.js';
import InstitutionalIdentityService from '../Services/InstitutionalIdentityService.js';
import { IdentityConfigurationError } from '../Errors/IdentityErrors.js';

let runtime = null;

async function optionalImport(specifier) {
  try { return await import(specifier); } catch { return null; }
}

function resolveFromApp(app, names) {
  for (const name of names) {
    const member = app?.[name];
    if (typeof member === 'function') {
      try { const value = member.call(app); if (value) return value; } catch {}
    } else if (member) return member;
  }
  const container = app?.container ?? app?.services;
  for (const name of names) {
    for (const method of ['make', 'resolve', 'get']) if (typeof container?.[method] === 'function') {
      try { const value = container[method](name); if (value) return value; } catch {}
    }
  }
  return null;
}

export async function discoverInstitutionalBindings({ app = null, request = null } = {}) {
  const host = app ?? request?.app ?? request?.context?.app ?? globalThis.RawNode?.app ?? null;
  const [hashModule, authModule, accessModule, securityModule] = await Promise.all([
    optionalImport('#hash'), optionalImport('#auth'), optionalImport('#access'), optionalImport('#security'),
  ]);
  return {
    app: host,
    database: resolveFromApp(host, ['db', 'database', 'rawmongo', 'mongo']),
    hash: resolveFromApp(host, ['hash']) ?? hashModule,
    auth: resolveFromApp(host, ['auth']) ?? authModule,
    access: resolveFromApp(host, ['access']) ?? accessModule,
    security: resolveFromApp(host, ['security']) ?? securityModule,
  };
}

export async function bootInstitutionalRuntime(options = {}) {
  if (runtime && !options.force) return runtime;
  const config = options.config ?? defaultConfig;
  const discovered = await discoverInstitutionalBindings(options);
  const bindings = { ...discovered, ...options };
  const driver = String(options.driver ?? config.driver).toLowerCase();
  if (config.production && driver === 'memory') throw new IdentityConfigurationError('Memory identity persistence is forbidden in production.');
  const repository = options.repository ?? (driver === 'rawmongo'
    ? new RawMongoIdentityRepository({ database: bindings.database, config })
    : new MemoryIdentityRepository());
  const hash = options.hashBridge ?? new RawNodeHashBridge(bindings.hash, { strict: config.security.requireRawNodeHash });
  const session = options.sessionBridge ?? new RawNodeSessionBridge({ sessionKey: config.session.key, production: config.production });
  const auth = options.authBridge ?? new RawNodeAuthBridge(bindings.auth, { strict: config.security.requireRawNodeAuth });
  const access = options.accessBridge ?? new RawNodeAccessBridge(bindings.access, { strict: config.security.requireRawNodeAccess });
  const audit = options.audit ?? new InstitutionalAuditService({ repository, security: bindings.security, clock: options.clock ?? Date });
  const identity = options.identity ?? new InstitutionalIdentityService({ repository, hash, session, auth, access, audit, config, clock: options.clock ?? Date });
  runtime = Object.freeze({ config, driver, repository, hash, session, auth, access, audit, identity, bindings, workflow: options.workflow ?? null });
  return runtime;
}

export async function getInstitutionalRuntime(options = {}) {
  return runtime ?? bootInstitutionalRuntime(options);
}

export function setInstitutionalWorkflow(workflow) {
  if (!runtime) throw new IdentityConfigurationError('Institutional runtime must be booted before workflow binding.');
  runtime = Object.freeze({ ...runtime, workflow });
  return runtime;
}

export function resetInstitutionalRuntimeForTesting() { runtime = null; }
