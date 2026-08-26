'use strict';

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
    throw new Error('RawNode Schema service is required. Pass { Schema } to migration up/down or construct the migration with a Schema instance.');
  }
  return schema;
}

function safeResolve(app, key) {
  try { return app?.resolve?.(key) ?? null; } catch { return null; }
}
