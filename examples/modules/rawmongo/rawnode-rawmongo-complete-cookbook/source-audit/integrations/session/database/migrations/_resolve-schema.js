'use strict';

/** Resolve RawNode's Schema service without coupling the standalone module to a package alias. */
export function resolveSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const schema = instance?.Schema
    || context?.Schema
    || context?.schema
    || safeResolve(app, 'schema')
    || safeResolve(app, 'database.schema')
    || globalThis.Schema
    || null;

  if (!schema || typeof schema.create !== 'function') {
    throw new TypeError('RawNode Schema service is required. Pass { Schema } to migration up/down or construct the migration with a Schema instance.');
  }
  return schema;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; }
  catch { return null; }
}
