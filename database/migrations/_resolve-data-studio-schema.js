'use strict';
export function resolveDataStudioSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const schema = instance?.Schema || context?.Schema || context?.schema || safeResolve(app,'schema') || safeResolve(app,'database.schema') || globalThis.Schema || null;
  if (!schema || typeof schema.ensureCollection !== 'function' || typeof schema.table !== 'function') throw new Error('RawNode Schema service is unavailable.');
  return schema;
}
function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
