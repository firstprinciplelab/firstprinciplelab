'use strict';

import { RouteConfigurationError } from './errors/RouteError.js';

export const ROUTE_MODULE_REGISTRAR = Symbol.for(
  'rawnode.routes.module.registrar',
);

export const ROUTE_MODULE_POLICIES = Object.freeze([
  'auto',
  'explicit',
  'ignore',
]);

/**
 * Mark a function as an explicit route-module registrar.
 *
 * Side-effect route files do not need this helper. It exists for applications
 * that intentionally export a callable route registration function.
 *
 * @param {Function} registrar
 * @returns {Function}
 */
export function defineRouteModule(registrar) {
  if (typeof registrar !== 'function') {
    throw new TypeError(
      'defineRouteModule(registrar) requires a function.',
    );
  }

  Object.defineProperty(
    registrar,
    ROUTE_MODULE_REGISTRAR,
    {
      configurable: false,
      enumerable: false,
      writable: false,
      value: true,
    },
  );

  return registrar;
}

export const defineRoutes = defineRouteModule;

/**
 * Inspect a loaded ESM namespace and identify an optional registrar without
 * invoking classes or callable RawNode facades.
 *
 * @param {Record<string, unknown>} moduleNamespace
 * @param {object} [options]
 * @returns {{handler: Function|null, exportName: string|null, mode: string, reason: string|null}}
 */
export function resolveRouteModuleRegistrar(
  moduleNamespace,
  options = {},
) {
  const policy = normalizeRouteModulePolicy(
    options.defaultExportPolicy,
  );

  if (policy === 'ignore') {
    return descriptor(
      null,
      null,
      'side-effect',
      'registrar-invocation-disabled',
    );
  }

  const named = moduleNamespace?.registerRoutes;
  if (typeof named === 'function') {
    assertRegistrarCallable(
      named,
      'registerRoutes',
    );

    return descriptor(
      named,
      'registerRoutes',
      'named-registrar',
      null,
    );
  }

  const candidate = moduleNamespace?.default;
  if (typeof candidate !== 'function') {
    return descriptor(
      null,
      null,
      'side-effect',
      candidate === undefined
        ? 'no-default-export'
        : 'default-export-not-callable',
    );
  }

  if (isExplicitRouteRegistrar(candidate)) {
    return descriptor(
      candidate,
      'default',
      'explicit-default-registrar',
      null,
    );
  }

  if (isFacadeLike(candidate)) {
    return descriptor(
      null,
      'default',
      'side-effect',
      'default-export-is-facade',
    );
  }

  if (isClassLike(candidate)) {
    return descriptor(
      null,
      'default',
      'side-effect',
      'default-export-is-class',
    );
  }

  if (policy === 'explicit') {
    return descriptor(
      null,
      'default',
      'side-effect',
      'default-registrar-not-explicit',
    );
  }

  /*
   * Compatibility mode: historical route modules that default-export a plain
   * function continue to work. Class constructors and callable facades never
   * enter this branch.
   */
  return descriptor(
    candidate,
    'default',
    'legacy-default-registrar',
    null,
  );
}

/**
 * Invoke a route module's optional registrar and return JSON-safe metadata.
 *
 * @param {Record<string, unknown>} moduleNamespace
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function invokeRouteModuleRegistrar(
  moduleNamespace,
  options = {},
) {
  const resolved = resolveRouteModuleRegistrar(
    moduleNamespace,
    options,
  );

  if (!resolved.handler) {
    return publicDescriptor(resolved);
  }

  await resolved.handler(
    options.context ?? null,
    Object.freeze({
      protocol: options.protocol || null,
      file: options.file || null,
      source: options.source || null,
      reload: options.reload === true,
    }),
  );

  return publicDescriptor(resolved);
}

export function normalizeRouteModulePolicy(
  value,
  fallback = 'auto',
) {
  const normalized = String(
    value || fallback,
  )
    .trim()
    .toLowerCase();

  if (ROUTE_MODULE_POLICIES.includes(normalized)) {
    return normalized;
  }

  throw new RouteConfigurationError(
    `Unknown route-module default export policy '${normalized}'.`,
    {
      code: 'ROUTE_MODULE_POLICY_INVALID',
      details: {
        policy: normalized,
        allowed: [...ROUTE_MODULE_POLICIES],
      },
    },
  );
}

export function isExplicitRouteRegistrar(value) {
  try {
    return (
      typeof value === 'function' &&
      value[ROUTE_MODULE_REGISTRAR] === true
    );
  } catch {
    return false;
  }
}

export function isFacadeLike(value) {
  if (typeof value !== 'function') {
    return false;
  }

  try {
    return (
      typeof value.getAccessor === 'function' &&
      typeof value.resolveFacadeInstance === 'function' &&
      typeof value.setApplication === 'function'
    );
  } catch {
    return false;
  }
}

export function isClassLike(value) {
  if (typeof value !== 'function') {
    return false;
  }

  if (classSource(value)) {
    return true;
  }

  /*
   * Proxies around classes stringify as native functions in some Node.js
   * releases. Their prototype constructor still exposes the underlying class.
   */
  try {
    const constructor = value.prototype?.constructor;
    if (
      constructor &&
      constructor !== value &&
      classSource(constructor)
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

function assertRegistrarCallable(
  registrar,
  exportName,
) {
  if (
    isClassLike(registrar) ||
    isFacadeLike(registrar)
  ) {
    throw new RouteConfigurationError(
      `Route module export '${exportName}' must be a registrar function, not a class or facade.`,
      {
        code: 'ROUTE_MODULE_REGISTRAR_INVALID',
        details: {
          exportName,
          type: isFacadeLike(registrar)
            ? 'facade'
            : 'class',
        },
      },
    );
  }
}

function classSource(value) {
  try {
    return /^\s*class(?:\s|\{)/u.test(
      Function.prototype.toString.call(value),
    );
  } catch {
    return false;
  }
}

function descriptor(
  handler,
  exportName,
  mode,
  reason,
) {
  return {
    handler,
    exportName,
    mode,
    reason,
  };
}

function publicDescriptor(value) {
  return Object.freeze({
    invoked: !!value.handler,
    exportName: value.exportName,
    mode: value.mode,
    reason: value.reason,
  });
}

export default defineRouteModule;


