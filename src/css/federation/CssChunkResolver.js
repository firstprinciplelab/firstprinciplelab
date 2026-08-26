'use strict';
import { deepFreeze } from '../intelligence/support.js';
export class CssChunkResolver {
  resolve(manifests = [], context = {}) { const cached = new Set(context.cachedHashes || []); const chunks = []; const seen = new Set(); for (const manifest of manifests) for (const chunk of manifest.chunks || []) { if (seen.has(chunk.hash || chunk.id)) continue; if (chunk.theme && context.theme && chunk.theme !== context.theme) continue; if (chunk.tenant && context.tenant && chunk.tenant !== context.tenant) continue; if (chunk.capabilities?.some((capability) => !(context.capabilities || []).includes(capability))) continue; seen.add(chunk.hash || chunk.id); chunks.push({ ...chunk, cached: cached.has(chunk.hash) }); } return deepFreeze({ chunks, fetch: chunks.filter((chunk) => !chunk.cached), cached: chunks.filter((chunk) => chunk.cached), bytes: chunks.filter((chunk) => !chunk.cached).reduce((sum, chunk) => sum + Number(chunk.bytes || 0), 0) }); }
}
export default CssChunkResolver;
