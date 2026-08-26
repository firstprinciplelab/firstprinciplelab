'use strict';

import { CacheObserverDefinition } from '#cache/studio/index.js';

export default class UserCacheObserver extends CacheObserverDefinition {
  static id = 'user-profile';
  static events = Object.freeze(['user:updated', 'user:deleted', 'user:role-changed']);
  static definitions = Object.freeze(['user-profile']);
  static postCommit = true;

  static async handle({ app, event }) {
    const payload = event?.payload || event || {};
    return await app.cacheDefinition('user-profile').flush(app, {
      tenantId: payload.tenantId || payload.tenant_id,
      userId: payload.userId || payload.user_id || payload.id,
    });
  }
}
