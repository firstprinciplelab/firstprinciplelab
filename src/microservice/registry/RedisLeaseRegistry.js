'use strict';

import { ServiceInstance } from './ServiceInstance.js';
import { DiscoveryError } from '../errors/MicroserviceError.js';

function command(client, args) {
  if (typeof client?.sendCommand === 'function') return client.sendCommand(args);
  const [name, ...rest] = args;
  const method = name.toLowerCase();
  if (typeof client?.[method] === 'function') return client[method](...rest);
  throw new DiscoveryError(`Redis client does not support ${name}.`, {
    code: 'MICROSERVICE_REDIS_COMMAND_MISSING',
  });
}

function pairs(value) {
  if (!Array.isArray(value)) return value || {};
  const output = {};
  for (let index = 0; index < value.length; index += 2) {
    output[String(value[index])] = value[index + 1];
  }
  return output;
}

export class RedisLeaseRegistry {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisLeaseRegistry requires a RawNode Redis client.');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:microservice:';
    this.namespace = options.namespace || 'default';
    this.leaseTtlMs = Math.max(1_000, Number(options.leaseTtlMs ?? 30_000));
    this.channel = `${this.prefix}${this.namespace}:changes`;
    this.servicesKey = `${this.prefix}${this.namespace}:services`;
    this.subscription = null;
    this._subscriptionPromise = null;
    this.listeners = new Map();
    this.closed = false;
    this.stats = {
      registered: 0,
      renewed: 0,
      deregistered: 0,
      lists: 0,
      expired: 0,
      errors: 0,
    };
  }

  serviceKey(service) {
    return `${this.prefix}${this.namespace}:service:${service}:instances`;
  }

  leaseKey(service, instanceId) {
    return `${this.prefix}${this.namespace}:lease:${service}:${instanceId}`;
  }

  async register(input, options = {}) {
    this.assertOpen();
    const ttlMs = Math.max(1_000, Number(options.ttlMs ?? this.leaseTtlMs));
    const now = Date.now();
    const instance = input instanceof ServiceInstance
      ? input
      : new ServiceInstance(input);
    const leased = new ServiceInstance({
      ...instance.toJSON(),
      registeredAt: instance.registeredAt || now,
      updatedAt: now,
      expiresAt: now + ttlMs,
    });
    await this.writeLease(leased, ttlMs, 'registered');
    this.stats.registered++;
    return leased;
  }

  async renew(service, instanceId, patch = {}, options = {}) {
    this.assertOpen();
    const current = (await this.list(service, { includeDegraded: true }))
      .find((entry) => entry.instanceId === String(instanceId));
    if (!current) {
      throw new DiscoveryError(
        `Cannot renew missing Redis lease '${service}/${instanceId}'.`,
        { code: 'MICROSERVICE_REGISTRY_INSTANCE_MISSING' },
      );
    }
    const ttlMs = Math.max(1_000, Number(options.ttlMs ?? this.leaseTtlMs));
    const now = Date.now();
    const next = new ServiceInstance({
      ...current.toJSON(),
      ...patch,
      service: current.service,
      instanceId: current.instanceId,
      registeredAt: current.registeredAt,
      updatedAt: now,
      expiresAt: now + ttlMs,
    });
    await this.writeLease(next, ttlMs, 'renewed');
    this.stats.renewed++;
    return next;
  }

  async writeLease(instance, ttlMs, type) {
    const script = [
      "redis.call('HSET',KEYS[1],ARGV[1],ARGV[2])",
      "redis.call('PSETEX',KEYS[2],ARGV[3],'1')",
      "redis.call('SADD',KEYS[3],ARGV[5])",
      "redis.call('PUBLISH',KEYS[4],ARGV[4])",
      'return 1',
    ].join(';');
    await command(this.redis, [
      'EVAL', script, 4,
      this.serviceKey(instance.service),
      this.leaseKey(instance.service, instance.instanceId),
      this.servicesKey,
      this.channel,
      instance.instanceId,
      JSON.stringify(instance.toJSON()),
      ttlMs,
      JSON.stringify({
        type,
        service: instance.service,
        instanceId: instance.instanceId,
      }),
      instance.service,
    ]);
  }

  async deregister(service, instanceId) {
    this.assertOpen();
    const script = [
      "local n=redis.call('HDEL',KEYS[1],ARGV[1])",
      "redis.call('DEL',KEYS[2])",
      "if redis.call('HLEN',KEYS[1])==0 then redis.call('SREM',KEYS[3],ARGV[3]);redis.call('DEL',KEYS[1]) end",
      "redis.call('PUBLISH',KEYS[4],ARGV[2])",
      'return n',
    ].join(';');
    const removed = await command(this.redis, [
      'EVAL', script, 4,
      this.serviceKey(service),
      this.leaseKey(service, instanceId),
      this.servicesKey,
      this.channel,
      String(instanceId),
      JSON.stringify({
        type: 'deregistered',
        service: String(service),
        instanceId: String(instanceId),
      }),
      String(service),
    ]);
    if (Number(removed) > 0) this.stats.deregistered++;
    return Number(removed) > 0;
  }

  async list(service, options = {}) {
    this.assertOpen();
    this.stats.lists++;
    const values = pairs(await command(this.redis, [
      'HGETALL',
      this.serviceKey(service),
    ]));
    const output = [];
    for (const [instanceId, raw] of Object.entries(values)) {
      try {
        const ttl = Number(await command(this.redis, [
          'PTTL',
          this.leaseKey(service, instanceId),
        ]));
        if (ttl <= 0) {
          await command(this.redis, [
            'HDEL',
            this.serviceKey(service),
            instanceId,
          ]);
          const remaining = Number(await command(this.redis, ['HLEN', this.serviceKey(service)]));
          if (remaining === 0) await command(this.redis, ['SREM', this.servicesKey, String(service)]);
          this.stats.expired++;
          continue;
        }
        const parsed = JSON.parse(
          Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw),
        );
        output.push(new ServiceInstance({
          ...parsed,
          expiresAt: Date.now() + ttl,
        }));
      } catch {
        this.stats.errors++;
      }
    }
    const states = options.states ? new Set(options.states) : null;
    return output
      .filter((instance) => !states || states.has(instance.state))
      .sort((left, right) => left.instanceId.localeCompare(right.instanceId));
  }

  async servicesList(options = {}) {
    this.assertOpen();
    const values = await command(this.redis, ['SMEMBERS', this.servicesKey]);
    const services = [];
    for (const value of values || []) {
      const service = Buffer.isBuffer(value) ? value.toString('utf8') : String(value);
      if (options.prune !== false) {
        const count = Number(await command(this.redis, ['HLEN', this.serviceKey(service)]));
        if (count <= 0) {
          await command(this.redis, ['SREM', this.servicesKey, service]);
          continue;
        }
      }
      services.push(service);
    }
    return services.sort();
  }

  watch(service, listener) {
    const key = String(service);
    const list = this.listeners.get(key) || new Set();
    list.add(listener);
    this.listeners.set(key, list);
    void this.ensureSubscription().catch(() => {});
    return () => {
      list.delete(listener);
      if (!list.size) this.listeners.delete(key);
    };
  }

  async ensureSubscription() {
    if (this.subscription || typeof this.redis?.subscribe !== 'function') {
      return this.subscription;
    }
    if (this._subscriptionPromise) return await this._subscriptionPromise;
    this.assertOpen();

    this._subscriptionPromise = (async () => {
      const handler = (message) => {
        try {
          const event = JSON.parse(
            Buffer.isBuffer(message) ? message.toString('utf8') : String(message),
          );
          for (const listener of this.listeners.get(event.service) || []) {
            try { listener(event); }
            catch { this.stats.errors++; }
          }
        } catch {
          this.stats.errors++;
        }
      };
      const subscription = await this.redis.subscribe(
        this.channel,
        handler,
        { serial: true },
      );
      await subscription?.ready?.();
      if (this.closed) {
        try { await subscription?.unsubscribe?.(); }
        catch {}
        return null;
      }
      this.subscription = subscription || {
        unsubscribe: () => this.redis.unsubscribe?.(this.channel, handler),
      };
      return this.subscription;
    })()
      .catch((error) => {
        this.stats.errors++;
        throw error;
      })
      .finally(() => {
        this._subscriptionPromise = null;
      });

    return await this._subscriptionPromise;
  }

  health() {
    return {
      ok: !this.closed,
      ready: !this.closed,
      driver: 'redis',
      namespace: this.namespace,
      prefix: this.prefix,
      subscribed: !!this.subscription,
      subscriptionPending: !!this._subscriptionPromise,
      stats: { ...this.stats },
    };
  }

  snapshot() {
    return this.health();
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    try { await this._subscriptionPromise; }
    catch {}
    try { await this.subscription?.unsubscribe?.(); }
    catch {}
    this.subscription = null;
    this.listeners.clear();
  }

  assertOpen() {
    if (this.closed) {
      throw new DiscoveryError('Redis service registry is closed.', {
        code: 'MICROSERVICE_REGISTRY_CLOSED',
      });
    }
  }
}

export default RedisLeaseRegistry;
