import { randomUUID } from 'node:crypto';

export const RENEW_IF_OWNED_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
`.trim();

export const RELEASE_IF_OWNED_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`.trim();

/**
 * Distributed lease with compare-and-renew and compare-and-delete semantics.
 * A worker can never renew or release a lease after ownership moved elsewhere.
 */
export class RedisLease {
  #redis;
  #key;
  #ttlMs;
  #token;
  #held = false;
  #timer = null;
  #closed = false;
  #evalStyle;

  constructor(redis, {
    key,
    ttlMs = 15_000,
    token = randomUUID(),
    evalStyle = 'auto',
  } = {}) {
    if (!redis || typeof redis !== 'object') throw new TypeError('redis client is required');
    if (typeof key !== 'string' || key.length === 0) throw new TypeError('key is required');
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 100) {
      throw new TypeError('ttlMs must be an integer >= 100');
    }
    if (!['auto', 'object', 'classic'].includes(evalStyle)) {
      throw new TypeError('evalStyle must be auto, object, or classic');
    }
    this.#redis = redis;
    this.#key = key;
    this.#ttlMs = ttlMs;
    this.#token = token;
    this.#evalStyle = evalStyle;
  }

  get key() { return this.#key; }
  get ttlMs() { return this.#ttlMs; }
  get token() { return this.#token; }
  get held() { return this.#held; }

  async acquire() {
    if (this.#closed) return false;
    const value = await this.#setNxPx();
    this.#held = value === 'OK' || value === true || value === 1;
    return this.#held;
  }

  async renew() {
    if (this.#closed || !this.#held) return false;
    const value = await this.#eval(RENEW_IF_OWNED_SCRIPT, [this.#token, String(this.#ttlMs)]);
    this.#held = Number(value) === 1 || value === true;
    if (!this.#held) this.stopAutoRenew();
    return this.#held;
  }

  async release() {
    this.stopAutoRenew();
    if (!this.#held) return false;
    const value = await this.#eval(RELEASE_IF_OWNED_SCRIPT, [this.#token]);
    const released = Number(value) === 1 || value === true;
    this.#held = false;
    return released;
  }

  startAutoRenew({ intervalMs = Math.floor(this.#ttlMs / 3), onLost = undefined } = {}) {
    if (!Number.isSafeInteger(intervalMs) || intervalMs < 25 || intervalMs >= this.#ttlMs) {
      throw new TypeError('intervalMs must be >= 25 and less than ttlMs');
    }
    if (onLost !== undefined && typeof onLost !== 'function') {
      throw new TypeError('onLost must be a function');
    }
    this.stopAutoRenew();
    const tick = async () => {
      this.#timer = null;
      try {
        const renewed = await this.renew();
        if (!renewed) {
          await onLost?.();
          return;
        }
      } catch (error) {
        this.#held = false;
        await onLost?.(error);
        return;
      }
      if (!this.#closed && this.#held) {
        this.#timer = setTimeout(tick, intervalMs);
        this.#timer.unref?.();
      }
    };
    this.#timer = setTimeout(tick, intervalMs);
    this.#timer.unref?.();
    return this;
  }

  stopAutoRenew() {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
    return this;
  }

  async close() {
    if (this.#closed) return false;
    this.#closed = true;
    return this.release();
  }

  async #setNxPx() {
    if (typeof this.#redis.set !== 'function') throw new TypeError('redis.set is required');
    try {
      return await this.#redis.set(this.#key, this.#token, { NX: true, PX: this.#ttlMs });
    } catch (error) {
      if (!isSignatureError(error)) throw error;
      return this.#redis.set(this.#key, this.#token, 'PX', this.#ttlMs, 'NX');
    }
  }

  async #eval(script, args) {
    if (typeof this.#redis.eval !== 'function') throw new TypeError('redis.eval is required');
    if (this.#evalStyle === 'object') {
      return this.#redis.eval(script, { keys: [this.#key], arguments: args });
    }
    if (this.#evalStyle === 'classic') {
      return this.#redis.eval(script, 1, this.#key, ...args);
    }
    try {
      return await this.#redis.eval(script, { keys: [this.#key], arguments: args });
    } catch (error) {
      if (!isSignatureError(error)) throw error;
      return this.#redis.eval(script, 1, this.#key, ...args);
    }
  }
}

function isSignatureError(error) {
  return error instanceof TypeError
    || error?.code === 'ERR_INVALID_ARG_TYPE'
    || error?.code === 'ERR_INVALID_ARGS';
}
