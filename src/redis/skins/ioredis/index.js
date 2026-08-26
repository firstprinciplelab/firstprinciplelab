'use strict';
// src/redis/skins/ioredis/index.js

// Stable compatibility entry point; keep one implementation to prevent the
// adapter and index surfaces from drifting apart.
export { IoRedisAdapter as default, IoRedisAdapter } from './adapter.js';
