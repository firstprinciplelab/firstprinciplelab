'use strict';

/**
 * RawMongo runtime bridge for RawNode Editor.
 *
 * The editor can run in either of these layouts:
 * 1. Integrated directly under the framework package scope (`src/editor`).
 * 2. Vendored as its own nested package (`src/editor/src/editor`).
 *
 * Node resolves `#...` package imports from the nearest package.json. In the
 * vendored layout the editor's package scope cannot see the framework root's
 * `#rawmongo` import map, so the framework provider injects the already-bound
 * RawMongo Mongo facade through configureRawMongoRuntime().
 */

const REQUIRED_METHODS = Object.freeze(['collection', 'ping', 'transaction']);

let facade = null;
let source = null;
let configuredAt = null;
let loadError = null;

function serializeError(error) {
  if (!error) return null;
  return Object.freeze({
    name: error.name || 'Error',
    code: error.code || null,
    message: error.message || String(error),
  });
}

function isRawMongoFacade(value) {
  if (!value || (typeof value !== 'object' && typeof value !== 'function')) return false;
  return REQUIRED_METHODS.every((method) => typeof value[method] === 'function');
}

function findRawMongoFacade(candidate) {
  const queue = [candidate];
  const seen = new Set();

  while (queue.length) {
    const value = queue.shift();
    if (!value || seen.has(value)) continue;
    if (typeof value !== 'object' && typeof value !== 'function') continue;
    seen.add(value);

    if (isRawMongoFacade(value)) return value;

    for (const key of ['Mongo', 'default', 'facade', 'runtime']) {
      try {
        if (value[key] != null) queue.push(value[key]);
      } catch {
        // Ignore hostile/lazy accessors and continue inspecting safe candidates.
      }
    }
  }

  return null;
}

function configurationError(message, code, details = null, cause = undefined) {
  const error = new Error(message, cause ? { cause } : undefined);
  error.name = 'EditorStorageConfigurationError';
  error.code = code;
  error.details = details;
  return error;
}

/**
 * Explicitly inject RawMongo's static Mongo facade.
 *
 * Accepted values:
 * - the facade itself (`Mongo`)
 * - a module namespace containing `{ Mongo }`
 * - a wrapper containing `default.Mongo`
 */
export function configureRawMongoRuntime(candidate, options = {}) {
  const next = findRawMongoFacade(candidate);

  if (!next) {
    throw configurationError(
      'RawNode Editor received an invalid RawMongo runtime. Expected a facade exposing collection(), ping(), and transaction().',
      'EDITOR_RAWMONGO_RUNTIME_INVALID',
      {
        source: options.source || null,
        requiredMethods: REQUIRED_METHODS.slice(),
      },
    );
  }

  if (facade && facade !== next && options.replace !== true) {
    throw configurationError(
      'RawNode Editor RawMongo runtime is already configured with a different facade.',
      'EDITOR_RAWMONGO_RUNTIME_ALREADY_CONFIGURED',
      {
        currentSource: source,
        requestedSource: options.source || null,
      },
    );
  }

  facade = next;
  source = String(options.source || source || 'injected');
  configuredAt = new Date().toISOString();
  return facade;
}

// Preserve the existing integrated-layout behavior. Failure is intentionally
// captured rather than thrown so the standalone editor package remains
// importable and a framework/container can inject RawMongo during registration.
try {
  const imported = await import('#rawmongo');
  configureRawMongoRuntime(imported, { source: '#rawmongo', replace: true });
} catch (error) {
  loadError = error;
}

export function rawMongoAvailable() {
  return isRawMongoFacade(facade);
}

export function requireRawMongo() {
  if (rawMongoAvailable()) return facade;

  const error = new Error(
    'RawNode Editor RawMongo repositories require the RawNode "#rawmongo" import alias or an injected Mongo facade. '
    + 'When the editor is installed as a nested package, call configureRawMongoRuntime(Mongo) from the framework provider.',
    loadError ? { cause: loadError } : undefined,
  );
  error.name = 'EditorStorageUnavailableError';
  error.code = 'EDITOR_RAWMONGO_UNAVAILABLE';
  error.details = rawMongoRuntimeDiagnostics();
  throw error;
}

/**
 * Returns the original automatic-import failure, if one occurred.
 * A non-null value is informational when rawMongoAvailable() is true because
 * explicit injection may have recovered the runtime successfully.
 */
export function rawMongoLoadError() {
  return loadError;
}

export function rawMongoRuntimeDiagnostics() {
  return Object.freeze({
    available: rawMongoAvailable(),
    source,
    configuredAt,
    requiredMethods: REQUIRED_METHODS.slice(),
    automaticImportError: serializeError(loadError),
  });
}
