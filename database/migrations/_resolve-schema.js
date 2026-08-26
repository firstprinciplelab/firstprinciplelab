'use strict';
export function resolveSchema(context = {}, instance = null) {
  const app = context.app || context.application || globalThis.app || null;
  const schema = instance?.Schema || context.Schema || context.schema || safeResolve(app, 'schema') || safeResolve(app, 'database.schema') || globalThis.Schema || null;
  if (!schema || (typeof schema.ensureCollection !== 'function' && typeof schema.create !== 'function')) throw new TypeError('RawNode Schema is required for Events migrations.');
  return schema;
}
export async function ensureCollection(Schema, name) { if (typeof Schema.ensureCollection === 'function') return Schema.ensureCollection(name); try { return await Schema.create(name, () => {}); } catch (error) { if (!/exist|namespace/i.test(error?.message || '')) throw error; } }
export async function dropIndexes(Schema, collection, names) { for (const name of names) await Schema.dropIndexIfExists?.(collection, name); }
function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
