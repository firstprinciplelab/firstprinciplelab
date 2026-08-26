'use strict';

import { IdempotencyConflictError } from '../errors/MicroserviceError.js';
import { randomId, sha256, sleep, stableStringify } from '../support/safe.js';

function command(client, args) {
  if (typeof client?.sendCommand === 'function') return client.sendCommand(args);
  const [name, ...rest] = args;
  const method = name.toLowerCase();
  if (typeof client?.[method] === 'function') return client[method](...rest);
  throw new TypeError(`Redis client does not support ${name}.`);
}
function text(value) {
  return Buffer.isBuffer(value)
    ? value.toString('utf8')
    : value == null ? null : String(value);
}

export class RedisIdempotencyStore {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisIdempotencyStore requires Redis.');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:microservice:idempotency:';
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.pendingTtlMs = Math.max(1, Number(options.pendingTtlMs) || 60_000);
    this.renewPending = options.renewPending !== false;
    this.renewEveryMs = Math.max(
      10,
      Number(options.renewEveryMs) || Math.floor(this.pendingTtlMs / 3),
    );
    this.pollMs = Math.max(5, Number(options.pollMs) || 25);
    this.owner = randomId('idem');
    this.leases = new Set();
    this.closed = false;
    this.stats = {
      acquired: 0,
      hits: 0,
      conflicts: 0,
      waits: 0,
      completed: 0,
      failed: 0,
      renewals: 0,
      renewalFailures: 0,
      leaseLosses: 0,
    };
  }

  key(id) { return `${this.prefix}${id}`; }
  fenceKey(id) { return `${this.prefix}fence:${id}`; }

  async run(id, payload, work, options = {}) {
    if (this.closed) throw closedError();
    const identity = String(id || '');
    if (!identity) return await work({ signal: options.signal || null, fencingToken: null });

    const key = this.key(identity);
    const fingerprint = options.fingerprint || sha256(stableStringify(payload));
    const owner = `${this.owner}:${randomId('op')}`;
    const ttlMs = Number(options.pendingTtlMs || this.pendingTtlMs);
    const pending = JSON.stringify({
      state: 'pending',
      owner,
      fingerprint,
      createdAt: Date.now(),
      fence: 0,
    });
    const script = [
      "if not redis.call('SET',KEYS[1],ARGV[1],'NX','PX',ARGV[2]) then return 0 end",
      "local fence=redis.call('INCR',KEYS[2])",
      "local value=cjson.decode(ARGV[1]);value.fence=fence",
      "redis.call('SET',KEYS[1],cjson.encode(value),'XX','PX',ARGV[2])",
      'return fence',
    ].join(';');

    const fence = Number(await command(this.redis, [
      'EVAL',
      script,
      2,
      key,
      this.fenceKey(identity),
      pending,
      ttlMs,
    ]));

    if (!(fence > 0)) {
      return await this.wait(key, fingerprint, payload, work, options);
    }

    this.stats.acquired++;
    return await this.executeOwned(
      identity,
      key,
      owner,
      fence,
      fingerprint,
      work,
      options,
    );
  }

  async executeOwned(id, key, owner, fence, fingerprint, work, options = {}) {
    const lease = this.startLease(
      key,
      owner,
      fence,
      Number(options.pendingTtlMs || this.pendingTtlMs),
      options,
    );

    try {
      const value = await work({ signal: lease.signal, owner, fencingToken: fence });
      lease.assertOwned();

      const record = JSON.stringify({
        state: 'completed',
        fingerprint,
        value,
        completedAt: Date.now(),
        fence,
      });
      const script = "local v=redis.call('GET',KEYS[1]);if not v then return 0 end;local o=cjson.decode(v);if o.owner~=ARGV[1] or tonumber(o.fence or 0)~=tonumber(ARGV[2]) then return -1 end;redis.call('SET',KEYS[1],ARGV[3],'PX',ARGV[4]);return 1";
      const updated = Number(await command(this.redis, [
        'EVAL',
        script,
        1,
        key,
        owner,
        fence,
        record,
        Number(options.ttlMs || this.ttlMs),
      ]));
      if (updated !== 1) throw leaseLost();
      this.stats.completed++;
      return value;
    } catch (error) {
      this.stats.failed++;
      const script = "local v=redis.call('GET',KEYS[1]);if not v then return 0 end;local o=cjson.decode(v);if o.owner==ARGV[1] and tonumber(o.fence or 0)==tonumber(ARGV[2]) then return redis.call('DEL',KEYS[1]) end;return 0";
      try {
        await command(this.redis, ['EVAL', script, 1, key, owner, fence]);
      } catch {}
      throw error;
    } finally {
      lease.close();
    }
  }

  startLease(key, owner, fence, ttlMs, options = {}) {
    const parentSignal = options.signal || null;
    const renewPending = options.renewPending ?? this.renewPending;
    const renewEveryMs = Number(options.renewEveryMs || this.renewEveryMs);
    const controller = new AbortController();
    let lost = null;
    let timer = null;

    const abortFromParent = () => controller.abort(parentSignal.reason);
    if (parentSignal?.aborted) controller.abort(parentSignal.reason);
    else parentSignal?.addEventListener?.('abort', abortFromParent, { once: true });

    const state = {
      signal: controller.signal,
      assertOwned() {
        if (lost) throw lost;
        if (controller.signal.aborted) {
          throw controller.signal.reason || Object.assign(
            new Error('Idempotent operation was aborted.'),
            { code: 'MICROSERVICE_IDEMPOTENCY_ABORTED', retryable: true },
          );
        }
        return true;
      },
      close: () => {
        if (timer) clearTimeout(timer);
        timer = null;
        parentSignal?.removeEventListener?.('abort', abortFromParent);
        this.leases.delete(state);
      },
    };

    const renew = async () => {
      timer = null;
      if (controller.signal.aborted || this.closed) return;
      try {
        const script = "local v=redis.call('GET',KEYS[1]);if not v then return 0 end;local o=cjson.decode(v);if o.owner~=ARGV[1] or tonumber(o.fence or 0)~=tonumber(ARGV[2]) or o.state~='pending' then return 0 end;return redis.call('PEXPIRE',KEYS[1],ARGV[3])";
        const renewed = Number(await command(this.redis, [
          'EVAL',
          script,
          1,
          key,
          owner,
          fence,
          ttlMs,
        ]));
        if (renewed !== 1) throw leaseLost();
        this.stats.renewals++;
      } catch (error) {
        lost = error?.code === 'MICROSERVICE_IDEMPOTENCY_LEASE_LOST'
          ? error
          : leaseLost(error);
        this.stats.renewalFailures++;
        this.stats.leaseLosses++;
        controller.abort(lost);
        return;
      }

      timer = setTimeout(renew, renewEveryMs);
      timer.unref?.();
    };

    if (renewPending) {
      timer = setTimeout(renew, renewEveryMs);
      timer.unref?.();
    }
    this.leases.add(state);
    return state;
  }

  async wait(key, fingerprint, payload, work, options = {}) {
    const deadlineAt = Number(options.deadlineAt || Date.now() + this.pendingTtlMs);
    this.stats.waits++;

    while (Date.now() < deadlineAt) {
      const raw = text(await command(this.redis, ['GET', key]));
      if (!raw) {
        return await this.run(
          key.slice(this.prefix.length),
          payload,
          work,
          { ...options, fingerprint },
        );
      }
      const record = JSON.parse(raw);
      if (record.fingerprint !== fingerprint) {
        this.stats.conflicts++;
        throw new IdempotencyConflictError();
      }
      if (record.state === 'completed') {
        this.stats.hits++;
        return record.value;
      }
      await sleep(this.pollMs, {
        signal: options.signal,
        ref: options.ref !== false,
      });
    }

    throw Object.assign(
      new Error('Timed out waiting for idempotent operation completion.'),
      { code: 'MICROSERVICE_IDEMPOTENCY_WAIT_TIMEOUT', retryable: true },
    );
  }

  snapshot() {
    return {
      driver: 'redis',
      prefix: this.prefix,
      ttlMs: this.ttlMs,
      pendingTtlMs: this.pendingTtlMs,
      renewPending: this.renewPending,
      renewEveryMs: this.renewEveryMs,
      activeLeases: this.leases.size,
      stats: { ...this.stats },
    };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const lease of [...this.leases]) lease.close();
    this.leases.clear();
  }
}

function leaseLost(cause = null) {
  return Object.assign(new Error('Idempotency lease was lost before completion.'), {
    code: 'MICROSERVICE_IDEMPOTENCY_LEASE_LOST',
    retryable: true,
    cause,
  });
}
function closedError() {
  return Object.assign(new Error('Idempotency store is closed.'), {
    code: 'MICROSERVICE_IDEMPOTENCY_STORE_CLOSED',
  });
}

export default RedisIdempotencyStore;
