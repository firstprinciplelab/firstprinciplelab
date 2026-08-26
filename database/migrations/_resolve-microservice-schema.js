'use strict';
export function resolveMicroserviceSchema(context = {}, instance = null) {
  const app = context?.app || context?.application || globalThis.app || null;
  const Schema = instance?.Schema || context?.Schema || context?.schema || safeResolve(app, 'schema') || safeResolve(app, 'database.schema') || globalThis.Schema;
  if (!Schema || (typeof Schema.ensureCollection !== 'function' && typeof Schema.create !== 'function')) throw new TypeError('RawNode Schema is required for Microservice Fabric migrations.');
  return Schema;
}
export async function ensureCollection(Schema, name) { if (typeof Schema.ensureCollection === 'function') return await Schema.ensureCollection(name); try { return await Schema.create(name, () => {}); } catch (error) { if (!/exist|namespace/i.test(error?.message || '')) throw error; } }
export async function dropIndexes(Schema, collection, names) { for (const name of names) await Schema.dropIndexIfExists?.(collection, name); }
function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
