'use strict';
export class CookbookRedisUnavailableError extends Error {
  constructor() { super('Redis is not bundled with this cookbook. Inject the existing RawNode Redis service in a bootstrapped application.'); this.code = 'COOKBOOK_REDIS_UNAVAILABLE'; }
}
export default Object.freeze({ CookbookRedisUnavailableError });
