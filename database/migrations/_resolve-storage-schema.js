'use strict';
export function resolveStorageSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const schema = instance?.Schema || context?.Schema || context?.schema || safeResolve(app, 'schema') || safeResolve(app, 'database.schema') || globalThis.Schema || null;
  if (!schema || typeof schema.ensureCollection !== 'function') throw new TypeError('RawNode Schema service is required for Storage Studio migrations.');
  return schema;
}
function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
