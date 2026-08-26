'use strict';

/** Resolve RawNode Schema without coupling Security to a package alias. */
export function resolveSecuritySchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const schema = instance?.Schema
    || context?.Schema
    || context?.schema
    || safeResolve(app, 'schema')
    || safeResolve(app, 'database.schema')
    || globalThis.Schema
    || null;
  if (!schema || (typeof schema.create !== 'function' && typeof schema.ensureCollection !== 'function')) {
    throw new TypeError('RawNode Schema is required. Pass { Schema } to migration up/down or construct the migration with a Schema instance.');
  }
  return schema;
}

export async function ensureSecurityCollection(Schema, name) {
  if (typeof Schema.ensureCollection === 'function') return await Schema.ensureCollection(name);
  try { return await Schema.create(name, () => {}); }
  catch (error) { if (/already exists|namespace exists|duplicate/i.test(error?.message || '')) return null; throw error; }
}

function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
