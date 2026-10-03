'use strict';

import { deepFreeze, normalizeHttpMethod, normalizeHttpPath } from '../support/index.js';

export class HttpServerRouteGraphCompiler {
  constructor(options = {}) { this.router = options.router || null; }
  compile(options = {}) {
    const router = options.router || this.router;
    const routeValues = options.routes || router?.list?.({ handlers: false }) || router?.routes || [];
    const definitions = options.definitions || [];
    const definitionByName = new Map(definitions.filter((entry) => entry.kind === 'endpoint').map((entry) => [entry.name, entry]));
    const routes = routeValues.map((route) => {
      const metadata = route?.meta?.httpStudio || route?.meta?.['http-studio'] || null;
      const contract = metadata || definitionByName.get(route.name) || null;
      return deepFreeze({
        id: route.id ?? null,
        name: route.name || contract?.name || null,
        method: normalizeHttpMethod(route.method || contract?.method || 'GET'),
        path: normalizeHttpPath(route.path || contract?.path || '/'),
        middleware: Object.freeze([...(route.middleware || contract?.middleware || [])].map((item) => typeof item === 'string' ? item : item?.name || item?.constructor?.name || 'anonymous')),
        session: route.usesSession !== false,
        contractId: contract?.id || route?.meta?.contractId || null,
        contractVersion: contract?.version || route?.meta?.contractVersion || null,
        request: contract?.request || null,
        response: contract?.response || null,
        auth: contract?.auth || null,
        idempotency: contract?.idempotency || null,
        cache: contract?.cache || null,
      });
    }).sort((a, b) => `${a.path}:${a.method}`.localeCompare(`${b.path}:${b.method}`));
    return deepFreeze({ protocol: 'http', direction: 'server', routes });
  }
}
export default HttpServerRouteGraphCompiler;
