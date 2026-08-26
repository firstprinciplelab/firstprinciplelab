'use strict';

import { configGet, safeResolve, safeUser, sendJson } from './support.js';

export class FeatureMiddleware {
  constructor(options = {}) {
    this.app = options.app || null;
    this.feature = String(options.feature || '').trim();
    this.expected = options.expected !== false;
    this.status = Number(options.status || 404);
  }

  async handle(request, response, next) {
    const enabled = await featureEnabled(this.app, this.feature, request);
    if (enabled === this.expected) return await next();
    return sendJson(response, this.status, { error: this.status === 404 ? 'Not Found' : 'Forbidden', code: 'FEATURE_UNAVAILABLE', feature: this.feature });
  }
}

export async function featureEnabled(app, feature, request) {
  const service = safeResolve(app, 'features', null) || safeResolve(app, 'feature.flags', null);
  const context = { request, user: safeUser(request), tenantId: request?.tenantId || null };
  try {
    if (typeof service?.enabled === 'function') return await service.enabled(feature, context);
    if (typeof service?.isEnabled === 'function') return await service.isEnabled(feature, context);
    if (typeof service?.get === 'function') return !!(await service.get(feature, context));
  } catch { return false; }
  return configGet(app, `features.${feature}`, false) === true;
}

export default FeatureMiddleware;
