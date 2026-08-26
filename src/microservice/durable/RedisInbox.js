'use strict';

import { randomId, sleep } from '../support/safe.js';

function command(client, args) {
  if (typeof client?.sendCommand === 'function') return client.sendCommand(args);
  const [name, ...rest] = args;
  const method = name.toLowerCase();
  if (typeof client?.[method] === 'function') return client[method](...rest);
  throw new TypeError(`Redis client does not support ${name}.`);
}
function text(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : value == null ? null : String(value); }
function number(value) { return Number(text(value)); }

const BEGIN_SCRIPT = `
local current = redis.call('GET', KEYS[1])
local fence = 1
local status = 1
if current then
  local ok, record = pcall(cjson.decode, current)
  if not ok then return {-1, 0} end
  local delivery = record.metadata and record.metadata.delivery or ''
  local repeatable = delivery == 'at-least-once' or delivery == 'request-ack'
  local stale = record.state == 'processing' and tonumber(record.leaseExpiresAt or 0) <= tonumber(ARGV[2])
  if ARGV[6] ~= '1' or not repeatable or not stale then return {0, tonumber(record.fence or 0)} end
  fence = tonumber(record.fence or 0) + 1
  status = 2
end
local record = {
  id = ARGV[1], state = 'processing', owner = ARGV[3], fence = fence,
  createdAt = tonumber(ARGV[2]), updatedAt = tonumber(ARGV[2]),
  expiresAt = tonumber(ARGV[4]), leaseExpiresAt = tonumber(ARGV[5]),
  metadata = cjson.decode(ARGV[7])
}
redis.call('SET', KEYS[1], cjson.encode(record), 'PX', ARGV[8])
return {status, fence}
`;
const RENEW_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return 0 end
local ok, record = pcall(cjson.decode, current)
if not ok or record.state ~= 'processing' then return 0 end
if record.owner ~= ARGV[1] or tonumber(record.fence or 0) ~= tonumber(ARGV[5]) then return -1 end
record.updatedAt = tonumber(ARGV[2])
record.leaseExpiresAt = tonumber(ARGV[3])
record.expiresAt = tonumber(ARGV[2]) + tonumber(ARGV[4])
redis.call('SET', KEYS[1], cjson.encode(record), 'PX', ARGV[4])
return 1
`;
const COMPLETE_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return 0 end
local ok, record = pcall(cjson.decode, current)
if not ok or record.state ~= 'processing' then return 0 end
if ARGV[1] ~= '' and (record.owner ~= ARGV[1] or tonumber(record.fence or 0) ~= tonumber(ARGV[5])) then return -1 end
record.state = 'completed'
record.result = cjson.decode(ARGV[2])
record.completedAt = tonumber(ARGV[3])
record.updatedAt = tonumber(ARGV[3])
record.expiresAt = tonumber(ARGV[3]) + tonumber(ARGV[4])
record.leaseExpiresAt = 0
record.owner = ''
redis.call('SET', KEYS[1], cjson.encode(record), 'PX', ARGV[4])
return 1
`;
const FAIL_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then return 0 end
local ok, record = pcall(cjson.decode, current)
if not ok or record.state ~= 'processing' then return 0 end
if ARGV[1] ~= '' and (record.owner ~= ARGV[1] or tonumber(record.fence or 0) ~= tonumber(ARGV[6])) then return -1 end
if ARGV[2] ~= '1' then return redis.call('DEL', KEYS[1]) end
record.state = 'failed'
record.error = cjson.decode(ARGV[3])
record.failedAt = tonumber(ARGV[4])
record.updatedAt = tonumber(ARGV[4])
record.expiresAt = tonumber(ARGV[4]) + tonumber(ARGV[5])
record.leaseExpiresAt = 0
record.owner = ''
redis.call('SET', KEYS[1], cjson.encode(record), 'PX', ARGV[5])
return 1
`;

export class RedisInbox {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisInbox requires Redis.');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:microservice:inbox:';
    this.ttlMs = Math.max(1, Number(options.ttlMs) || 86_400_000);
    this.processingTtlMs = Math.max(1, Number(options.processingTtlMs) || 60_000);
    this.renewProcessing = options.renewProcessing !== false;
    this.renewEveryMs = Math.max(10, Number(options.renewEveryMs) || Math.floor(this.processingTtlMs / 3));
    this.pollMs = Math.max(5, Number(options.pollMs) || 25);
    this.owners = new Map();
    this.closed = false;
    this.stats = { admitted: 0, duplicates: 0, reclaimed: 0, completed: 0, failed: 0, waited: 0, waitTimeouts: 0, renewals: 0, renewalFailures: 0, leaseLost: 0 };
  }
  key(id) { return `${this.prefix}${String(id)}`; }

  async begin(id, metadata = {}) { return (await this.claim(id, metadata)).acquired; }

  async claim(id, metadata = {}) {
    if (this.closed) throw inboxError('Inbox is closed.', 'MICROSERVICE_INBOX_CLOSED');
    const key = String(id);
    const now = Date.now();
    const repeatable = repeatableDelivery(metadata?.delivery);
    const owner = randomId('inbox-owner');
    const expiresAt = now + this.ttlMs;
    const leaseExpiresAt = repeatable ? now + this.processingTtlMs : expiresAt;
    // The record outlives the processing lease so a new owner can atomically
    // reclaim the same message and advance its fence.
    const ttl = Math.max(this.ttlMs, this.processingTtlMs);
    const result = await command(this.redis, [
      'EVAL', BEGIN_SCRIPT, 1, this.key(key), key, now, owner, expiresAt,
      leaseExpiresAt, repeatable ? '1' : '0', JSON.stringify(metadata || {}), ttl,
    ]);
    const status = Array.isArray(result) ? number(result[0]) : number(result);
    const fence = Array.isArray(result) ? number(result[1]) : 0;
    if (status === -1) throw inboxError('Redis inbox record is malformed.', 'MICROSERVICE_INBOX_RECORD_INVALID');
    if (status === 0) {
      this.stats.duplicates++;
      return Object.freeze({ acquired: false, duplicate: true, reclaimed: false, owner: null, fencingToken: fence, signal: null });
    }

    const previous = this.owners.get(key);
    if (previous) this.markLeaseLost(key, previous, leaseLostError('Inbox ownership was superseded by a newer claim.'));
    const lease = {
      owner,
      fence,
      delivery: metadata?.delivery || null,
      timer: null,
      controller: new AbortController(),
      lost: false,
    };
    this.owners.set(key, lease);
    if (status === 2) this.stats.reclaimed++; else this.stats.admitted++;
    this.startRenewal(key, lease);
    return claimResult(true, lease, { reclaimed: status === 2 });
  }

  async renew(id, options = {}) {
    const key = String(id);
    const lease = this.resolveLease(key, options);
    if (!lease || !repeatableDelivery(lease.delivery ?? options.delivery)) return false;
    return await this.renewLease(key, lease);
  }

  async renewLease(key, lease) {
    const now = Date.now();
    const ttl = Math.max(this.ttlMs, this.processingTtlMs);
    const result = number(await command(this.redis, [
      'EVAL', RENEW_SCRIPT, 1, this.key(key), lease.owner, now,
      now + this.processingTtlMs, ttl, lease.fence,
    ]));
    if (result === 1) { this.stats.renewals++; return true; }
    this.stats.renewalFailures++;
    this.markLeaseLost(key, lease, leaseLostError());
    return false;
  }

  async get(id) {
    const raw = text(await command(this.redis, ['GET', this.key(id)]));
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }

  async complete(id, result = null, options = {}) {
    const key = String(id);
    const lease = this.resolveLease(key, options);
    const owner = lease?.owner || options.owner || '';
    const fence = lease?.fence ?? options.fencingToken ?? options.fence ?? 0;
    this.stopRenewal(key, lease);
    const now = Date.now();
    const updated = number(await command(this.redis, [
      'EVAL', COMPLETE_SCRIPT, 1, this.key(key), owner,
      JSON.stringify(result ?? null), now, this.ttlMs, fence,
    ]));
    if (updated === -1) {
      this.markLeaseLost(key, lease, leaseLostError());
      return false;
    }
    if (updated === 1) this.stats.completed++;
    this.deleteLeaseIfOwned(key, lease);
    return updated === 1;
  }

  async fail(id, error = null, options = {}) {
    const key = String(id);
    const lease = this.resolveLease(key, options);
    const owner = lease?.owner || options.owner || '';
    const fence = lease?.fence ?? options.fencingToken ?? options.fence ?? 0;
    this.stopRenewal(key, lease);
    this.stats.failed++;
    const now = Date.now();
    const updated = number(await command(this.redis, [
      'EVAL', FAIL_SCRIPT, 1, this.key(key), owner,
      options.retain === true ? '1' : '0', JSON.stringify(normalizeError(error)),
      now, this.ttlMs, fence,
    ]));
    if (updated === -1) {
      this.markLeaseLost(key, lease, leaseLostError());
      return false;
    }
    this.deleteLeaseIfOwned(key, lease);
    return updated > 0;
  }

  async wait(id, options = {}) {
    const deadlineAt = Number(options.deadlineAt || Date.now() + this.ttlMs);
    this.stats.waited++;
    while (Date.now() < deadlineAt) {
      if (options.signal?.aborted) throw options.signal.reason instanceof Error ? options.signal.reason : inboxError('Inbox wait aborted.', 'MICROSERVICE_INBOX_WAIT_ABORTED');
      const record = await this.get(id);
      if (!record || record.state !== 'processing') return record;
      if (reclaimable(record, Date.now())) return record;
      await sleep(Math.min(this.pollMs, Math.max(1, deadlineAt - Date.now())), { signal: options.signal, ref: options.ref !== false });
    }
    this.stats.waitTimeouts++;
    throw inboxError(`Timed out waiting for inbox message '${id}'.`, 'MICROSERVICE_INBOX_WAIT_TIMEOUT', true);
  }

  startRenewal(id, lease = this.owners.get(String(id))) {
    if (!lease || !this.renewProcessing || !repeatableDelivery(lease.delivery)) return;
    const key = String(id);
    const tick = async () => {
      lease.timer = null;
      try { if (!await this.renewLease(key, lease)) return; }
      catch (error) { this.stats.renewalFailures++; this.markLeaseLost(key, lease, leaseLostError(error)); return; }
      lease.timer = setTimeout(tick, this.renewEveryMs);
      lease.timer.unref?.();
    };
    lease.timer = setTimeout(tick, this.renewEveryMs);
    lease.timer.unref?.();
  }

  resolveLease(key, options = {}) {
    const current = this.owners.get(String(key));
    const owner = options.owner ?? options.lease?.owner;
    const fence = options.fencingToken ?? options.fence ?? options.lease?.fencingToken;
    if (owner == null && fence == null) return current || null;
    if (current && String(current.owner) === String(owner) && Number(current.fence) === Number(fence)) return current;
    return {
      owner: owner == null ? '' : String(owner),
      fence: Number(fence || 0),
      delivery: options.delivery || options.lease?.delivery || null,
      timer: null,
      controller: null,
      lost: false,
      detached: true,
    };
  }

  stopRenewal(key, lease = null) {
    const current = this.owners.get(String(key));
    const target = lease || current;
    if (target?.timer) clearTimeout(target.timer);
    if (target) target.timer = null;
  }

  markLeaseLost(key, lease, error = leaseLostError()) {
    if (!lease || lease.lost) return;
    lease.lost = true;
    this.stopRenewal(key, lease);
    this.stats.leaseLost++;
    if (lease.controller && !lease.controller.signal.aborted) lease.controller.abort(error);
    this.deleteLeaseIfOwned(key, lease);
  }

  deleteLeaseIfOwned(key, lease) {
    const current = this.owners.get(String(key));
    if (!lease || current === lease || (
      current
      && String(current.owner) === String(lease.owner)
      && Number(current.fence) === Number(lease.fence)
    )) this.owners.delete(String(key));
  }

  snapshot() { return { driver: 'redis', prefix: this.prefix, ttlMs: this.ttlMs, processingTtlMs: this.processingTtlMs, renewProcessing: this.renewProcessing, renewEveryMs: this.renewEveryMs, pollMs: this.pollMs, owned: this.owners.size, stats: { ...this.stats } }; }
  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const [id, lease] of [...this.owners]) this.markLeaseLost(id, lease, inboxError('Inbox closed.', 'MICROSERVICE_INBOX_CLOSED'));
    this.owners.clear();
  }
}

function claimResult(acquired, lease, extra = {}) {
  return Object.freeze({
    acquired,
    duplicate: acquired !== true,
    reclaimed: extra.reclaimed === true,
    owner: acquired ? lease.owner : null,
    fencingToken: Number(lease?.fence || 0),
    signal: acquired ? lease.controller.signal : null,
    delivery: lease?.delivery || null,
  });
}
function reclaimable(record, now) { return record?.state === 'processing' && repeatableDelivery(record.metadata?.delivery) && Number(record.leaseExpiresAt || 0) <= now; }
function repeatableDelivery(mode) { return mode === 'at-least-once' || mode === 'request-ack'; }
function normalizeError(error) { return { code: error?.code || null, message: error?.message || String(error), retryable: error?.retryable === true, delivery: error?.delivery || null }; }
function leaseLostError(cause = null) { return Object.assign(new Error('Inbox ownership lease was lost before completion.'), { code: 'MICROSERVICE_INBOX_LEASE_LOST', retryable: true, cause }); }
function inboxError(message, code, retryable = false) { return Object.assign(new Error(message), { code, retryable }); }

export default RedisInbox;
