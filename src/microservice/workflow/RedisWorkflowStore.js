'use strict';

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

/** Durable optimistic workflow store with renewable ownership leases. */
export class RedisWorkflowStore {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisWorkflowStore requires Redis.');
    this.redis = redis;
    this.prefix = options.prefix || 'rawnode:microservice:workflow:';
    this.indexKey = `${this.prefix}index`;
    this.retentionMs = Math.max(1, Number(options.retentionMs) || 30 * 86_400_000);
    this.stats = {
      created: 0,
      read: 0,
      updated: 0,
      conflicts: 0,
      claimed: 0,
      claimRejected: 0,
      renewed: 0,
      released: 0,
      recovered: 0,
      deleted: 0,
      listed: 0,
    };
  }

  key(id) { return `${this.prefix}record:${String(id)}`; }

  async create(record) {
    const value = normalizeRecord(record, this.retentionMs);
    const result = text(await command(this.redis, [
      'SET',
      this.key(value.id),
      JSON.stringify(value),
      'NX',
      'PX',
      ttlFor(value, this.retentionMs),
    ]));
    if (result !== 'OK') throw workflowExists(value.id);
    await command(this.redis, ['ZADD', this.indexKey, String(value.updatedAt), value.id]);
    this.stats.created++;
    return value;
  }

  async get(id) {
    const raw = text(await command(this.redis, ['GET', this.key(id)]));
    this.stats.read++;
    if (!raw) return null;
    try { return JSON.parse(raw); }
    catch { return null; }
  }

  async update(id, patch, options = {}) {
    const key = this.key(id);
    const current = await this.get(id);
    if (!current) return null;
    const expected = options.expectedRevision == null ? -1 : Number(options.expectedRevision);
    const owner = options.owner == null ? '' : String(options.owner);
    const fence = options.fencingToken == null ? -1 : Number(options.fencingToken);
    const next = normalizeRecord({
      ...current,
      ...structuredClone(patch || {}),
      id: current.id,
      revision: Number(current.revision || 0) + 1,
      updatedAt: Date.now(),
    }, this.retentionMs);

    const script = [
      "local raw=redis.call('GET',KEYS[1])",
      "if not raw then return -2 end",
      "local current=cjson.decode(raw)",
      "local expected=tonumber(ARGV[1])",
      "if expected>=0 and tonumber(current.revision or 0)~=expected then return -1 end",
      "local owner=ARGV[2]",
      "local fence=tonumber(ARGV[3])",
      "if owner~='' and (current.leaseOwner~=owner or tonumber(current.fencingToken or 0)~=fence) then return -3 end",
      "local next=cjson.decode(ARGV[4])",
      "next.leaseOwner=current.leaseOwner",
      "next.leaseUntil=current.leaseUntil",
      "next.fencingToken=current.fencingToken",
      "redis.call('SET',KEYS[1],cjson.encode(next),'PX',ARGV[5])",
      "redis.call('ZADD',KEYS[2],ARGV[6],ARGV[7])",
      'return 1',
    ].join(';');

    const result = Number(await command(this.redis, [
      'EVAL',
      script,
      2,
      key,
      this.indexKey,
      String(expected),
      owner,
      String(fence),
      JSON.stringify(next),
      String(ttlFor(next, this.retentionMs)),
      String(next.updatedAt),
      String(next.id),
    ]));
    if (result === -1) throw this.conflict();
    if (result === -2) return null;
    if (result === -3) throw this.leaseLost();
    this.stats.updated++;
    return await this.get(id);
  }

  async claim(id, owner, options = {}) {
    const key = this.key(id);
    const now = Number(options.now || Date.now());
    const ttlMs = Math.max(1, Number(options.ttlMs) || 30_000);
    const script = [
      "local raw=redis.call('GET',KEYS[1])",
      "if not raw then return false end",
      "local value=cjson.decode(raw)",
      "local now=tonumber(ARGV[1])",
      "local owner=ARGV[2]",
      "if value.leaseOwner and value.leaseOwner~=cjson.null and value.leaseOwner~='' and value.leaseOwner~=owner and tonumber(value.leaseUntil or 0)>now then return false end",
      "value.leaseOwner=owner",
      "value.leaseUntil=now+tonumber(ARGV[3])",
      "value.fencingToken=tonumber(value.fencingToken or 0)+1",
      "value.revision=tonumber(value.revision or 0)+1",
      "value.updatedAt=now",
      "redis.call('SET',KEYS[1],cjson.encode(value),'PX',ARGV[4])",
      "redis.call('ZADD',KEYS[2],now,value.id)",
      "return cjson.encode(value)",
    ].join(';');
    const raw = text(await command(this.redis, [
      'EVAL',
      script,
      2,
      key,
      this.indexKey,
      String(now),
      String(owner),
      String(ttlMs),
      String(ttlFor(await this.get(id) || { expiresAt: now + this.retentionMs }, this.retentionMs)),
    ]));
    if (!raw) {
      this.stats.claimRejected++;
      return null;
    }
    this.stats.claimed++;
    return JSON.parse(raw);
  }

  async renewClaim(id, owner, fencingToken, options = {}) {
    const now = Number(options.now || Date.now());
    const ttlMs = Math.max(1, Number(options.ttlMs) || 30_000);
    const script = [
      "local raw=redis.call('GET',KEYS[1])",
      "if not raw then return 0 end",
      "local value=cjson.decode(raw)",
      "if value.leaseOwner~=ARGV[1] or tonumber(value.fencingToken or 0)~=tonumber(ARGV[2]) then return 0 end",
      "if tonumber(value.leaseUntil or 0)<=tonumber(ARGV[3]) then return 0 end",
      "value.leaseUntil=tonumber(ARGV[3])+tonumber(ARGV[4])",
      "value.updatedAt=tonumber(ARGV[3])",
      "redis.call('SET',KEYS[1],cjson.encode(value),'KEEPTTL')",
      "redis.call('ZADD',KEYS[2],ARGV[3],value.id)",
      'return 1',
    ].join(';');
    const result = Number(await command(this.redis, [
      'EVAL',
      script,
      2,
      this.key(id),
      this.indexKey,
      String(owner),
      String(fencingToken),
      String(now),
      String(ttlMs),
    ]));
    if (result === 1) this.stats.renewed++;
    return result === 1;
  }

  async releaseClaim(id, owner, fencingToken) {
    const script = [
      "local raw=redis.call('GET',KEYS[1])",
      "if not raw then return 0 end",
      "local value=cjson.decode(raw)",
      "if value.leaseOwner~=ARGV[1] or tonumber(value.fencingToken or 0)~=tonumber(ARGV[2]) then return 0 end",
      "value.leaseOwner=cjson.null",
      "value.leaseUntil=cjson.null",
      "value.updatedAt=tonumber(ARGV[3])",
      "redis.call('SET',KEYS[1],cjson.encode(value),'KEEPTTL')",
      "redis.call('ZADD',KEYS[2],ARGV[3],value.id)",
      'return 1',
    ].join(';');
    const now = Date.now();
    const result = Number(await command(this.redis, [
      'EVAL',
      script,
      2,
      this.key(id),
      this.indexKey,
      String(owner),
      String(fencingToken),
      String(now),
    ]));
    if (result === 1) this.stats.released++;
    return result === 1;
  }

  async recoverable(options = {}) {
    const now = Number(options.now || Date.now());
    const states = new Set(options.states || ['running', 'compensating']);
    const limit = Math.max(1, Number(options.limit) || 100);
    const ids = await command(this.redis, [
      'ZRANGE',
      this.indexKey,
      '0',
      String(Math.min(10_000, limit * 8) - 1),
    ]);
    const values = [];
    for (const id of ids || []) {
      const record = await this.get(text(id));
      if (!record) {
        try { await command(this.redis, ['ZREM', this.indexKey, text(id)]); }
        catch {}
        continue;
      }
      if (!states.has(record.state)) continue;
      if (record.leaseOwner && Number(record.leaseUntil || 0) > now) continue;
      values.push(record);
      if (values.length >= limit) break;
    }
    this.stats.recovered += values.length;
    return values;
  }

  conflict() {
    this.stats.conflicts++;
    return revisionConflict();
  }

  leaseLost() {
    this.stats.conflicts++;
    return workflowLeaseLost();
  }

  async list(options = {}) {
    const limit = Math.max(1, Number(options.limit) || 100);
    const overfetch = Math.min(10_000, Math.max(limit, limit * 4));
    const ids = await command(this.redis, [
      'ZREVRANGE',
      this.indexKey,
      '0',
      String(overfetch - 1),
    ]);
    const values = [];
    for (const id of ids || []) {
      const record = await this.get(text(id));
      if (!record) {
        try { await command(this.redis, ['ZREM', this.indexKey, text(id)]); }
        catch {}
        continue;
      }
      if (options.name && record.name !== options.name) continue;
      if (options.state && record.state !== options.state) continue;
      values.push(record);
      if (values.length >= limit) break;
    }
    this.stats.listed++;
    return values;
  }

  async delete(id) {
    const key = String(id);
    const result = Number(await command(this.redis, ['DEL', this.key(key)]));
    await command(this.redis, ['ZREM', this.indexKey, key]);
    if (result > 0) this.stats.deleted++;
    return result > 0;
  }

  snapshot() {
    return {
      driver: 'redis',
      prefix: this.prefix,
      retentionMs: this.retentionMs,
      distributedClaims: true,
      stats: { ...this.stats },
    };
  }

  async close() {}
}

function normalizeRecord(record, retentionMs) {
  const now = Date.now();
  return {
    ...structuredClone(record),
    id: String(record.id),
    revision: Number(record.revision || 0),
    fencingToken: Number(record.fencingToken || 0),
    leaseOwner: record.leaseOwner || null,
    leaseUntil: record.leaseUntil == null ? null : Number(record.leaseUntil),
    createdAt: Number(record.createdAt || now),
    updatedAt: Number(record.updatedAt || now),
    expiresAt: Number(record.expiresAt || now + retentionMs),
  };
}
function ttlFor(record, fallback) {
  return Math.max(1, Number(record.expiresAt || 0) - Date.now() || fallback);
}
function workflowExists(id) {
  return Object.assign(new Error(`Workflow '${id}' already exists.`), {
    code: 'MICROSERVICE_WORKFLOW_EXISTS',
  });
}
function revisionConflict() {
  return Object.assign(new Error('Workflow revision conflict.'), {
    code: 'MICROSERVICE_WORKFLOW_REVISION_CONFLICT',
    retryable: true,
  });
}
function workflowLeaseLost() {
  return Object.assign(new Error('Workflow ownership lease was lost.'), {
    code: 'MICROSERVICE_WORKFLOW_LEASE_LOST',
    retryable: true,
  });
}

export default RedisWorkflowStore;
