'use strict';

// app/Websocket/Middleware/ChatRateLimit.js
import { chatError } from '../Support/ChatError.js';

const MAX_ROUTE_BUCKETS = 64;

export default class ChatRateLimit {
  static protocols = ['ws'];

  constructor(app = null) {
    this.app = app;
  }

  async handle(context, next) {
    const route = context.route;
    const policy = route?.routeLimits?.rate;
    if (!policy) return await next();

    const limit = Math.max(1, Number(policy.limit) || 1);
    const windowMs = Math.max(100, Number(policy.windowMs) || 1_000);
    const now = Date.now();
    const socket = context.request.socket;
    if (!socket.data || typeof socket.data !== 'object') socket.data = Object.create(null);
    let buckets = socket.data.__chatRateLimits;
    if (!(buckets instanceof Map)) {
      buckets = new Map();
      socket.data.__chatRateLimits = buckets;
    }

    const key = String(route.nameOrSignature);
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) bucket = { count: 0, resetAt: now + windowMs };
    bucket.count++;
    buckets.set(key, bucket);

    while (buckets.size > MAX_ROUTE_BUCKETS) buckets.delete(buckets.keys().next().value);

    if (bucket.count > limit) {
      resolveMetrics(this.app)?.increment?.('rateLimitRejections');
      throw chatError('Too many chat operations. Please slow down.', 'CHAT_RATE_LIMITED', {
        status: 429,
        retryable: true,
        expose: true,
        details: { retryAfterMs: Math.max(0, bucket.resetAt - now) },
      });
    }

    return await next();
  }
}

function resolveMetrics(app) {
  try { return app?.resolve?.('chat.metrics') || null; } catch { return null; }
}
