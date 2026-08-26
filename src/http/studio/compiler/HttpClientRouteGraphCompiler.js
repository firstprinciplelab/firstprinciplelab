'use strict';
import { deepFreeze } from '../support/index.js';
export class HttpClientRouteGraphCompiler {
  compile(options = {}) {
    const definitions = options.definitions || [];
    const routes = definitions.filter((entry) => entry.kind === 'endpoint' && entry.client?.expose !== false).map((entry) => deepFreeze({
      name: entry.name,
      protocol: 'http',
      direction: 'client-to-server',
      kind: 'http',
      method: entry.method,
      path: entry.path,
      timeoutMs: entry.timeoutMs,
      maxPayloadBytes: entry.request?.maxBytes || 0,
      maxResponseBytes: entry.response?.maxBytes || 0,
      idempotency: entry.idempotency || null,
      metadata: deepFreeze({
        httpStudio: true,
        endpointId: entry.id,
        contractVersion: entry.version,
        responseMode: entry.response?.mode || 'json',
      }),
      tags: Object.freeze([...(entry.tags || [])]),
    })).sort((a, b) => a.name.localeCompare(b.name));
    return deepFreeze({ protocol: 'http', direction: 'client', routes });
  }
}
export default HttpClientRouteGraphCompiler;
