'use strict';

import { writeFile } from 'node:fs/promises';
import { ConfigKernel } from './kernel/ConfigKernel.js';
import { ConfigError } from './errors/ConfigError.js';
import { generateTypeDeclarations } from './schema/TypeGenerator.js';
import { mergeMutable, safeClone, setMutable, deleteMutable } from './internal/primitives.js';
import { ValidationWorkerPool } from './workers/ValidationWorkerPool.js';

export function installEnterpriseRuntime(service, options = {}) {
  if (!service || (typeof service !== 'object' && typeof service !== 'function')) throw new TypeError('installEnterpriseRuntime(service) requires a service');
  if (service.__rawnodeEnterpriseRuntimeInstalled) return service;
  Object.defineProperty(service, '__rawnodeEnterpriseRuntimeInstalled', { value: true, enumerable: false });

  const initial = service.snapshotRef || service._tree || (typeof service.snapshot === 'function' ? safeSnapshot(service) : {});
  const kernel = new ConfigKernel({
    ...options,
    profile: options.profile || process.env.RAWNODE_CONFIG_PROFILE || 'compat',
    env: options.env || service.options?.env || service.opts?.env,
    initial,
    tenantResolver: options.tenantResolver,
  });
  const runtime = {
    kernel,
    prepared: new WeakSet(),
    validationPool: null,
    options,
    legacy: service,
  };
  Object.defineProperty(service, '_enterpriseRuntime', { value: runtime, enumerable: false, configurable: true });
  Object.defineProperty(service, 'enterprise', { value: createEnterpriseFacade(service, runtime), enumerable: false, configurable: true });
  Object.defineProperty(service, 'profileName', { get: () => kernel.profile.name, enumerable: false, configurable: true });
  service.configureEnterpriseRuntime = function configureEnterpriseRuntime(next = {}) {
    kernel.configure({
      ...next,
      profile: next.profile || next.compatibility?.name || next.compatibility || kernel.profile.name,
      profileOverrides: next.compatibilityOverrides || next.profileOverrides,
      env: next.env || next.environment,
      application: next.application || next.appName,
      tenantResolver: Object.prototype.hasOwnProperty.call(next, 'tenantResolver') ? next.tenantResolver : kernel._trustedTenantResolver,
    });
    runtime.options = { ...runtime.options, ...next };
    return this;
  };

  const originalPublish = typeof service._publish === 'function' ? service._publish.bind(service) : null;
  if (originalPublish) {
    service._publish = function enterpriseKernelPublish(candidate, meta = {}) {
      const prepared = candidate && typeof candidate === 'object' && runtime.prepared.has(candidate);
      const result = kernel.commitSync(candidate, {
        prepared,
        stage: meta.stage || 'publish',
        source: meta.source || 'config',
        actor: meta.actor || 'system',
        generation: meta.generation,
        metadata: meta.metadata,
        persistLastKnownGood: meta.persistLastKnownGood,
      });
      originalPublish(result.snapshot.value, meta);
      return meta.returnCommit === true ? result : undefined;
    };
  }

  service._prepareEnterpriseCandidate = async function prepareEnterpriseCandidate(candidate, meta = {}) {
    const prepared = await kernel.prepare(candidate, meta);
    if (prepared.candidate && typeof prepared.candidate === 'object') runtime.prepared.add(prepared.candidate);
    return prepared.candidate;
  };

  service._prepareEnterpriseCandidateSync = function prepareEnterpriseCandidateSync(candidate, meta = {}) {
    const prepared = kernel.prepareSync(candidate, meta);
    if (prepared.candidate && typeof prepared.candidate === 'object') runtime.prepared.add(prepared.candidate);
    return prepared.candidate;
  };

  service._validateInEnterpriseWorker = async function validateInEnterpriseWorker(snapshot, schema, opts = {}) {
    if (!runtime.validationPool) runtime.validationPool = new ValidationWorkerPool({ ...(options.workers || {}), size: options.workers?.size || 1 });
    return runtime.validationPool.validate(snapshot, schema, opts);
  };

  const legacyDefineSchema = typeof service.defineSchema === 'function' ? service.defineSchema.bind(service) : null;
  const legacyRemoveSchema = typeof service.removeSchema === 'function' ? service.removeSchema.bind(service) : null;
  const legacyMigrateSchema = typeof service.migrateSchema === 'function' ? service.migrateSchema.bind(service) : null;

  service.defineSchema = function defineSchema(namespace, schema, opts = {}) {
    legacyDefineSchema?.(namespace, schema, opts);
    kernel.defineSchema(namespace, schema, opts);
    return this;
  };
  service.registerSchema = service.defineSchema;
  service.defineEnterpriseSchema = function defineEnterpriseSchema(namespace, schema, opts = {}) {
    kernel.defineSchema(namespace, schema, opts);
    return this;
  };
  service.removeSchema = function removeSchema(namespace) {
    const legacy = legacyRemoveSchema ? legacyRemoveSchema(namespace) : false;
    const enterprise = kernel.schemas.remove(namespace);
    return legacy || enterprise;
  };
  service.migrateSchema = function migrateSchema(from, to, migration, opts = {}) {
    legacyMigrateSchema?.(from, to, migration, opts);
    kernel.migrate(from, to, migration, opts);
    return this;
  };
  service.generateTypes = async function generateTypes(opts = {}) {
    const declaration = generateTypeDeclarations(kernel.schemas, opts);
    if (opts.path) await writeFile(opts.path, declaration, 'utf8');
    return opts.path ? { path: opts.path, declarations: declaration } : declaration;
  };

  service.view = function view(namespace = '', context = {}) { return kernel.view(namespace, context); };
  service.required = function required(path) { const value = typeof this.get === 'function' ? this.get(path) : kernel.get(path); if (value === undefined) throw new ConfigError(`Missing configuration key: ${path}`, { code: 'CONFIG_KEY_MISSING', path }); return value; };
  service.pick = function pick(paths = []) { return Object.fromEntries(paths.map((path) => [path, typeof this.get === 'function' ? this.get(path) : kernel.get(path)])); };
  service.getString = service.getString || function getString(path, fallback) { return kernel.view('').string(path, fallback); };
  service.getInteger = service.getInteger || function getInteger(path, fallback) { return kernel.view('').integer(path, fallback); };
  service.getObject = service.getObject || function getObject(path, fallback) { return kernel.view('').object(path, fallback); };
  service.getDuration = service.getDuration || function getDuration(path, fallback) { return kernel.view('').duration(path, fallback); };
  service.getBytes = service.getBytes || function getBytes(path, fallback) { return kernel.view('').bytes(path, fallback); };
  service.getURL = service.getURL || function getURL(path, fallback) { return kernel.view('').url(path, fallback); };
  service.subscribeEnterprise = function subscribeEnterprise(path, listener, opts = {}) { return kernel.subscribe(path, listener, opts); };
  if (typeof service.subscribe !== 'function') service.subscribe = service.subscribeEnterprise;
  service.withContext = function withContext(context, fn) { return kernel.withContext(context, fn); };
  service.diagnostics = function diagnostics(opts = {}) { return kernel.diagnostics.list(opts); };
  service.recoverLastKnownGood = function recoverLastKnownGood(opts = {}) { return kernel.recover(opts); };
  service.registerSecretProvider = function registerSecretProvider(name, provider, opts = {}) {
    const key = String(name || provider?.name || '').trim();
    if (!key) throw new TypeError('secret provider name required');

    const legacyRegistry = this.secretManager;
    const enterpriseRegistry = kernel.secrets;
    const legacyExists = legacyRegistry?.providers?.has?.(key) === true;
    const enterpriseExists = enterpriseRegistry?.providers?.has?.(key) === true;

    if ((legacyExists || enterpriseExists) && opts.replace !== true) {
      throw new ConfigError(`Secret provider already registered: ${key}`, {
        code: 'CONFIG_SECRET_PROVIDER_DUPLICATE',
        stage: 'secret',
      });
    }

    if (legacyExists) legacyRegistry.unregister?.(key);
    if (enterpriseExists) enterpriseRegistry.unregister?.(key);

    // Existing public secretRef()/resolveSecretRef() methods use the
    // compatibility manager, while ConfigKernel views and plugins use the
    // enterprise registry. Register the same provider in both atomically.
    legacyRegistry?.register?.(key, provider, { ...opts, replace: true });
    enterpriseRegistry.register(key, provider, { ...opts, replace: true });
    return this;
  };
  if (typeof service.secretRef !== 'function') service.secretRef = function secretRef(provider, key, meta = {}) { return kernel.secrets.ref(provider, key, meta); };
  if (typeof service.resolveSecretRef !== 'function') service.resolveSecretRef = function resolveSecretRef(ref, context = {}) { return kernel.secrets.resolve(ref, context); };

  service.enterpriseTransaction = createTransactionMethod(service, runtime);
  if (typeof service.transaction !== 'function') service.transaction = service.enterpriseTransaction;

  const originalClose = typeof service.close === 'function' ? service.close.bind(service) : null;
  service.close = async function closeEnterpriseRuntime(...args) {
    if (runtime.closePromise) return runtime.closePromise;
    runtime.closePromise = (async () => {
      let legacyResult;
      if (originalClose) legacyResult = await originalClose(...args);
      await runtime.validationPool?.close?.();
      await kernel.close();
      closeWatchers(this);
      return legacyResult || this;
    })();
    return runtime.closePromise;
  };

  kernel.on('commit', (result) => {
    try { service.emit?.('enterprise:commit', result); } catch {}
  });

  return service;
}

function createTransactionMethod(service, runtime) {
  return async function transaction(callbackOrOptions, maybeOptions = {}) {
    const callback = typeof callbackOrOptions === 'function' ? callbackOrOptions : null;
    const options = callback ? maybeOptions : (callbackOrOptions || {});
    const tx = runtime.kernel.transaction(options);
    const adapter = {
      set(path, value) { tx.set(path, value); return adapter; },
      merge(value, path = '') { tx.merge(value, path); return adapter; },
      delete(path) { tx.delete(path); return adapter; },
      del(path) { tx.delete(path); return adapter; },
      get(path, fallback) { return tx.get(path, fallback); },
      has(path) { return tx.has(path); },
      diff(opts) { return tx.diff(opts); },
      dryRun() { return tx.dryRun(); },
      rollback() { tx.rollback(); return adapter; },
      async commit(commitOptions = {}) { return commitLegacyTransaction(service, runtime, tx, { ...options, ...commitOptions }); },
    };
    if (!callback) return adapter;
    try {
      const value = await callback(adapter);
      const commit = await adapter.commit(options);
      return runtime.kernel.profile.preserveLegacyReturns ? service : { value, commit };
    } catch (error) { if (tx.state === 'open') tx.rollback(); throw error; }
  };
}

async function commitLegacyTransaction(service, runtime, tx, options) {
  if (tx.state !== 'open') throw new ConfigError(`Transaction is ${tx.state}`, { code: 'CONFIG_TRANSACTION_CLOSED' });
  const prepared = await runtime.kernel.prepare(tx.candidate, { stage: 'transaction', source: options.source || 'transaction', actor: options.actor });
  runtime.prepared.add(prepared.candidate);
  applyRuntimeOperations(service, tx.operations);
  let result;
  if (typeof service._publish === 'function') result = service._publish(prepared.candidate, { source: options.source || 'transaction', actor: options.actor || 'runtime', stage: 'transaction', returnCommit: true });
  else {
    result = runtime.kernel.commitSync(prepared.candidate, { prepared: true, source: options.source || 'transaction', actor: options.actor || 'runtime' });
    if ('_tree' in service) service._tree = result.snapshot.value;
    if ('snapshotRef' in service) service.snapshotRef = result.snapshot.value;
  }
  tx.state = 'committed';
  return result;
}

function applyRuntimeOperations(service, operations) {
  const target = service.runtimeOverrides || service._runtime;
  if (!target || typeof target !== 'object') return;
  for (const operation of operations) {
    if (operation.op === 'set') setMutable(target, operation.path, safeClone(operation.value));
    else if (operation.op === 'merge') {
      if (operation.path) {
        const root = {};
        setMutable(root, operation.path, operation.value);
        mergeMutable(target, root);
      } else mergeMutable(target, operation.value || {});
    } else if (operation.op === 'delete') deleteMutable(target, operation.path);
  }
}

function createEnterpriseFacade(service, runtime) {
  return Object.freeze({
    kernel: runtime.kernel,
    get profile() { return runtime.kernel.profile; },
    schemas: runtime.kernel.schemas,
    secrets: runtime.kernel.secrets,
    plugins: runtime.kernel.plugins,
    metrics: runtime.kernel.metrics,
    diagnostics: runtime.kernel.diagnostics,
    health: () => runtime.kernel.health(),
    transaction: (...args) => service.enterpriseTransaction(...args),
    close: () => service.close(),
  });
}

function closeWatchers(service) {
  if (service.watchers instanceof Map) {
    for (const watcher of service.watchers.values()) try { watcher.close?.(); } catch {}
    service.watchers.clear();
  }
}

function safeSnapshot(service) {
  try { return service.snapshot({ maskSecrets: false }); }
  catch { try { return service.snapshot(); } catch { return {}; } }
}

export default installEnterpriseRuntime;
