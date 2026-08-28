'use strict';
// src/redis/skins/ioredis/adapter.js
import { RawNodeRedis } from '../../client.js';

/**
 * Compatibility skin for applications migrating from ioredis-style method
 * calls. Command methods are generated once on RawNodeRedis.prototype, so this
 * class intentionally adds no per-call Proxy or duplicate implementations.
 */
export class IoRedisAdapter extends RawNodeRedis {}

export default IoRedisAdapter;
