'use strict';

export class RedisQuarantineStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('RedisQuarantineStore requires a Redis client.');
    this.client = client;
    this.name = options.name || 'redis-quarantine';
    this.distributed = true;
    this.prefix = options.prefix || 'rawnode:security:quarantine:';
    this.scanCount = Math.max(10, Number(options.scanCount) || 250);
    this.maxScanIterations = Math.max(1, Number(options.maxScanIterations) || 100);
    this.stats = { puts: 0, gets: 0, deletes: 0, lists: 0, scanned: 0, expired: 0, errors: 0 };
  }

  key(type, fingerprint, tenantId = null) { return `${this.prefix}${tenantId || '*'}:${type}:${fingerprint}`; }

  async put(record) {
    const ttl = record.expiresAt ? Math.max(1, new Date(record.expiresAt).getTime() - Date.now()) : null;
    const args = ['SET', this.key(record.type, record.fingerprint, record.tenantId), JSON.stringify(record)];
    if (ttl) args.push('PX', ttl);
    await command(this.client, args);
    this.stats.puts++;
    return record;
  }

  async get(type, fingerprint, tenantId = null) {
    this.stats.gets++;
    for (const key of unique([this.key(type, fingerprint, tenantId), this.key(type, fingerprint, null)])) {
      const value = await command(this.client, ['GET', key]);
      if (!value) continue;
      const row = parse(value);
      if (!row) {
        await command(this.client, ['DEL', key]).catch(() => {});
        continue;
      }
      if (expired(row)) {
        this.stats.expired++;
        await command(this.client, ['DEL', key]).catch(() => {});
        continue;
      }
      return row;
    }
    return null;
  }

  async delete(type, fingerprint, tenantId = null) {
    const keys = unique([this.key(type, fingerprint, tenantId), this.key(type, fingerprint, null)]);
    const count = Number(await command(this.client, ['DEL', ...keys])) || 0;
    if (count) this.stats.deletes += count;
    return count > 0;
  }

  async list(options = {}) {
    const limit = Math.max(1, Math.min(100_000, Number(options.limit) || 1_000));
    const pattern = `${this.prefix}${options.tenantId || '*'}:${options.type || '*'}:*`;
    const keys = [];
    let cursor = String(options.cursor || '0');
    let iterations = 0;
    do {
      const response = await command(this.client, ['SCAN', cursor, 'MATCH', pattern, 'COUNT', this.scanCount]);
      const normalized = normalizeScan(response);
      cursor = normalized.cursor;
      for (const key of normalized.keys) {
        keys.push(String(key));
        if (keys.length >= limit) break;
      }
      this.stats.scanned += normalized.keys.length;
      iterations++;
    } while (cursor !== '0' && keys.length < limit && iterations < this.maxScanIterations);

    const rows = [];
    for (let index = 0; index < keys.length && rows.length < limit; index += 100) {
      const batch = keys.slice(index, index + 100);
      const values = await command(this.client, ['MGET', ...batch]);
      const list = Array.isArray(values) ? values : [];
      const stale = [];
      for (let child = 0; child < batch.length; child++) {
        const row = parse(list[child]);
        if (!row || expired(row)) {
          stale.push(batch[child]);
          if (row) this.stats.expired++;
          continue;
        }
        if (options.tenantId && row.tenantId !== options.tenantId) continue;
        if (options.type && row.type !== options.type) continue;
        rows.push(row);
        if (rows.length >= limit) break;
      }
      if (stale.length) await command(this.client, ['DEL', ...stale]).catch(() => {});
      if ((index & 511) === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    this.stats.lists++;
    return rows;
  }

  async health() {
    try {
      const pong = await command(this.client, ['PING']);
      return { ok: /pong|ok|1/i.test(String(pong)), ready: true, live: true, distributed: true, name: this.name, stats: { ...this.stats } };
    } catch (error) {
      this.stats.errors++;
      return { ok: false, ready: false, live: true, distributed: true, name: this.name, error: error?.message, stats: { ...this.stats } };
    }
  }

  snapshot() {
    return {
      name: this.name,
      distributed: true,
      prefix: this.prefix,
      scanCount: this.scanCount,
      maxScanIterations: this.maxScanIterations,
      stats: { ...this.stats },
    };
  }

  async close() {}
}

async function command(client, args) {
  if (typeof client.sendCommand === 'function') return await client.sendCommand(args);
  if (typeof client.command === 'function') return await client.command(args);
  const method = String(args[0]).toLowerCase();
  if (typeof client[method] === 'function') return await client[method](...args.slice(1));
  throw new TypeError(`Redis client does not expose command '${args[0]}'.`);
}
function parse(value) {
  if (value == null) return null;
  try { return JSON.parse(Buffer.isBuffer(value) ? value.toString('utf8') : String(value)); }
  catch { return null; }
}
function expired(row) { return !!row?.expiresAt && Date.parse(row.expiresAt) <= Date.now(); }
function unique(values) { return [...new Set(values.filter(Boolean))]; }
function normalizeScan(value) {
  if (Array.isArray(value)) return { cursor: String(value[0] || '0'), keys: Array.isArray(value[1]) ? value[1] : [] };
  return { cursor: String(value?.cursor ?? value?.[0] ?? '0'), keys: value?.keys || value?.[1] || [] };
}

export default RedisQuarantineStore;
