'use strict';

/**
 * Canonical public method manifest for the callable RawNode Config facade.
 *
 * The manifest is intentionally additive. A method is only attached when the
 * backing service implements it, so compatibility adapters can expose a
 * smaller surface without throwing during construction.
 */
export const CONFIG_PUBLIC_METHODS = Object.freeze([
  // Lifecycle
  'boot', 'reload', 'start', 'close', 'freeze', 'unfreeze',

  // Reads and typed access
  'get', 'require', 'required', 'getByTokens', 'has', 'hasByTokens',
  'getString', 'getNumber', 'getInteger', 'getBoolean', 'getArray',
  'getObject', 'getEnum', 'getDuration', 'getBytes', 'getURL',
  'keys', 'entries', 'select', 'pick', 'snapshot', 'toJSON', 'explain',
  'errors', 'warnings', 'validate', 'validateCandidate',

  // Mutations and transactions
  'set', 'merge', 'unset', 'del', 'delete', 'transaction',
  'enterpriseTransaction', 'tryUpdate', 'persist',

  // Observation and scoped views
  'subscribe', 'subscribeEnterprise', 'on', 'once', 'off', 'emit',
  'namespace', 'view', 'withContext',

  // Plugins and hooks
  'use', 'usePlugin', 'usePlugins', 'unuse', 'listPlugins',

  // Sources and snapshots
  'overlayEnvPreview', 'overlayEnvDryRun', 'overlayEnv',
  'applyEnvOverlay', 'loadSnapshot', 'loadSnapshotSync', 'loadSnapshotAsync',

  // Enterprise control plane
  'version', 'generation', 'hash', 'health', 'history', 'audit',
  'metrics', 'metricsSnapshot', 'enterpriseMetrics', 'metricsText',
  'markSource', 'policyCheck', 'signPatchEnvelope', 'verifyPatchEnvelope',
  'patchKeyStatus', 'applyPatchEnvelope', 'rollback',

  // Request, tenant, and effective configuration
  'withRequestConfig', 'getEffective', 'forTenant', 'forRequest',
  'forRequestAsync',

  // Secrets
  'secretRef', 'resolveSecretRef', 'registerSecretProvider',
  'resolveSecret', 'resolveSecrets', 'invalidateSecrets', 'secretStatus',

  // Schemas, migrations, and generated types
  'defineSchema', 'registerSchema', 'defineEnterpriseSchema',
  'removeSchema', 'migrateSchema', 'schemaInfo', 'generateTypes',

  // Introspection and recovery
  'publicSurface', 'lifecycle', 'lastKnownGood', 'diagnostics',
  'recoverLastKnownGood',
]);

export const CONFIG_PUBLIC_PROPERTIES = Object.freeze([
  'enterprise', 'profileName', 'compatibility', 'ConfigKernel',
  'SchemaRegistry', 'SecretRegistry',
]);

/**
 * Compatibility baseline captured before the enterprise convergence work.
 * CI uses this as a minimum surface; new methods may be added, existing ones
 * may not disappear or change their broad callable contract.
 */
export const V1_COMPATIBILITY_MANIFEST = Object.freeze({
  schemaVersion: 1,
  defaultProfile: 'compat',
  callableNamespace: true,
  arrayMerge: 'replace',
  publicMethods: Object.freeze([
    'boot', 'reload', 'freeze', 'unfreeze', 'get', 'getNumber',
    'getBoolean', 'getArray', 'getEnum', 'has', 'keys', 'entries',
    'snapshot', 'toJSON', 'explain', 'errors', 'set', 'persist', 'on',
    'namespace', 'use', 'usePlugin', 'unuse', 'listPlugins',
    'overlayEnvPreview', 'overlayEnvDryRun', 'overlayEnv',
    'applyEnvOverlay', 'validate', 'loadSnapshot',
  ]),
});

/**
 * Build the Laravel-like callable facade:
 *
 *   config('database').get('connections.mongodb.host')
 *   config.get('database.default')
 *
 * @param {object} service
 * @param {{methods?: string[], properties?: string[], extras?: object}} options
 * @returns {Function}
 */
export function createCallableFacade(service, options = {}) {
  if (!service || typeof service.namespace !== 'function') {
    throw new TypeError('Config service with namespace() is required');
  }

  const callable = function configNamespace(namespace = '') {
    return service.namespace(String(namespace || ''));
  };

  const methodNames = new Set([
    ...CONFIG_PUBLIC_METHODS,
    ...(Array.isArray(options.methods) ? options.methods : []),
  ]);

  for (const name of methodNames) {
    if (name === 'publicSurface' || typeof service[name] !== 'function') continue;
    Object.defineProperty(callable, name, {
      value: service[name].bind(service),
      enumerable: true,
      configurable: true,
      writable: false,
    });
  }

  Object.defineProperty(callable, 'publicSurface', {
    value: () => describePublicSurface(callable),
    enumerable: true,
    configurable: true,
    writable: false,
  });

  const extras = options.extras && typeof options.extras === 'object'
    ? options.extras
    : Object.create(null);
  const propertyNames = new Set([
    ...CONFIG_PUBLIC_PROPERTIES,
    ...(Array.isArray(options.properties) ? options.properties : []),
  ]);

  for (const name of propertyNames) {
    if (!(name in service) && !(name in extras)) continue;
    Object.defineProperty(callable, name, {
      get: () => (name in extras ? extras[name] : service[name]),
      enumerable: false,
      configurable: true,
    });
  }

  Object.defineProperties(callable, {
    _service: { value: service, enumerable: false, configurable: false },
    core: { value: service, enumerable: false, configurable: false },
    [Symbol.toStringTag]: { value: 'RawNodeConfig', enumerable: false },
  });

  return callable;
}

export function describePublicSurface(value) {
  const methods = Object.create(null);
  for (const name of CONFIG_PUBLIC_METHODS) {
    methods[name] = typeof value?.[name];
  }

  const properties = Object.create(null);
  for (const name of CONFIG_PUBLIC_PROPERTIES) {
    properties[name] = value != null && name in Object(value)
      ? typeof value[name]
      : 'undefined';
  }

  return Object.freeze({
    schemaVersion: 1,
    callable: typeof value === 'function',
    methods: Object.freeze(methods),
    properties: Object.freeze(properties),
  });
}

export function comparePublicSurface(value, manifest = V1_COMPATIBILITY_MANIFEST) {
  const missing = [];
  const changed = [];

  if (manifest.callableNamespace === true && typeof value !== 'function') {
    changed.push({ name: '<callable>', expected: 'function', actual: typeof value });
  }

  for (const name of manifest.publicMethods || []) {
    const actual = typeof value?.[name];
    if (actual === 'undefined') missing.push(name);
    else if (actual !== 'function') changed.push({ name, expected: 'function', actual });
  }

  return Object.freeze({
    ok: missing.length === 0 && changed.length === 0,
    missing: Object.freeze(missing),
    changed: Object.freeze(changed),
  });
}

export default createCallableFacade;
