export {
  RedisConfiguration as default,
  RedisConfiguration,
  Configuration,
  normalizeRedisOptions,
  parseRedisEndpoint,
  validateRedisOptions,
  safeRedisOptions,
  REDIS_COMPATIBILITY_PROFILES,
  REDIS_PROFILE_ALIASES,
  normalizeRedisProfileName,
  resolveRedisCompatibilityProfile,
} from './index.js';
export type { RedisClientOptions, RedisProfileName } from './index.js';
