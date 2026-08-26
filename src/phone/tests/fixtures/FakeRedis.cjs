'use strict';

class FakeRedis {
  constructor() {
    this.streams = new Map();
    this.groups = new Map();
    this.hashes = new Map();
    this.sortedSets = new Map();
    this.values = new Map();
    this.counter = 0;
  }

  _stream(name) {
    if (!this.streams.has(name)) this.streams.set(name, []);
    return this.streams.get(name);
  }

  _group(stream, group) {
    const key = `${stream}\0${group}`;
    if (!this.groups.has(key)) this.groups.set(key, { stream, group, lastIndex: -1, pending: new Map() });
    return this.groups.get(key);
  }

  _hash(name) {
    if (!this.hashes.has(name)) this.hashes.set(name, new Map());
    return this.hashes.get(name);
  }

  _zset(name) {
    if (!this.sortedSets.has(name)) this.sortedSets.set(name, new Map());
    return this.sortedSets.get(name);
  }

  async pipeline(commands = []) {
    const output = [];
    for (const command of commands) {
      const [name, ...args] = command;
      const fn = this[String(name).toLowerCase()];
      if (typeof fn !== 'function') throw new Error(`Unsupported fake Redis command: ${name}`);
      output.push(await fn.apply(this, args));
    }
    return output;
  }

  async xgroup(operation, stream, group) {
    if (String(operation).toUpperCase() !== 'CREATE') throw new Error('Unsupported XGROUP operation');
    const key = `${stream}\0${group}`;
    if (this.groups.has(key)) throw new Error('BUSYGROUP Consumer Group name already exists');
    this._stream(stream);
    this.groups.set(key, { stream, group, lastIndex: -1, pending: new Map() });
    return 'OK';
  }

  async xadd(stream, ...args) {
    let index = 0;
    if (String(args[index]).toUpperCase() === 'MAXLEN') {
      index += 1;
      if (args[index] === '~') index += 1;
      index += 1;
    }
    const requestedId = args[index++];
    const id = requestedId === '*' ? `${++this.counter}-0` : String(requestedId);
    const fields = args.slice(index).map((value) => String(value));
    this._stream(stream).push([id, fields]);
    return id;
  }

  async xreadgroup(...args) {
    let index = 0;
    if (String(args[index++]).toUpperCase() !== 'GROUP') throw new Error('GROUP required');
    const groupName = String(args[index++]);
    const consumer = String(args[index++]);
    let count = 1;
    while (index < args.length && String(args[index]).toUpperCase() !== 'STREAMS') {
      const token = String(args[index++]).toUpperCase();
      if (token === 'COUNT') count = Number(args[index++]);
      else if (token === 'BLOCK') index += 1;
    }
    index += 1;
    const streamName = String(args[index++]);
    const selector = String(args[index++]);
    if (selector !== '>') throw new Error('Fake Redis only supports new-entry reads');
    const group = this._group(streamName, groupName);
    const stream = this._stream(streamName);
    const entries = [];
    for (let i = group.lastIndex + 1; i < stream.length && entries.length < count; i += 1) {
      const entry = stream[i];
      entries.push(entry);
      group.lastIndex = i;
      group.pending.set(entry[0], { entry, consumer, deliveredAt: Date.now() });
    }
    return entries.length ? [[streamName, entries]] : null;
  }

  async xautoclaim(stream, groupName, consumer, minIdle, _start, ...args) {
    const group = this._group(stream, groupName);
    let count = 100;
    const countIndex = args.findIndex((value) => String(value).toUpperCase() === 'COUNT');
    if (countIndex >= 0) count = Number(args[countIndex + 1]);
    const now = Date.now();
    const entries = [];
    for (const pending of group.pending.values()) {
      if (entries.length >= count) break;
      if (now - pending.deliveredAt < Number(minIdle)) continue;
      pending.consumer = String(consumer);
      pending.deliveredAt = now;
      entries.push(pending.entry);
    }
    return ['0-0', entries, []];
  }

  async xclaim(stream, groupName, consumer, _minIdle, ...ids) {
    const justIdIndex = ids.findIndex((value) => String(value).toUpperCase() === 'JUSTID');
    if (justIdIndex >= 0) ids.splice(justIdIndex, 1);
    const group = this._group(stream, groupName);
    const output = [];
    for (const id of ids) {
      const pending = group.pending.get(String(id));
      if (!pending) continue;
      pending.consumer = String(consumer);
      pending.deliveredAt = Date.now();
      output.push(String(id));
    }
    return output;
  }

  async xack(stream, groupName, ...ids) {
    const group = this._group(stream, groupName);
    let count = 0;
    for (const id of ids.flat()) if (group.pending.delete(String(id))) count += 1;
    return count;
  }

  async xdel(stream, ...ids) {
    const remove = new Set(ids.flat().map(String));
    const entries = this._stream(stream);
    const removedIndexes = [];
    let count = 0;
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      if (remove.has(entries[index][0])) {
        entries.splice(index, 1);
        removedIndexes.push(index);
        count += 1;
      }
    }
    // Redis consumer groups track a last-delivered ID rather than an array index.
    // Adjust this test double so deleting an older entry cannot make a newer entry
    // invisible to the next XREADGROUP call.
    for (const group of this.groups.values()) {
      if (group.stream !== stream) continue;
      const beforeCursor = removedIndexes.filter((index) => index <= group.lastIndex).length;
      group.lastIndex = Math.max(-1, group.lastIndex - beforeCursor);
    }
    return count;
  }

  async xrange(stream, start, end, ...args) {
    let count = Infinity;
    const countIndex = args.findIndex((value) => String(value).toUpperCase() === 'COUNT');
    if (countIndex >= 0) count = Number(args[countIndex + 1]);
    if (args[0]?.COUNT) count = Number(args[0].COUNT);
    const inRange = (id) => (start === '-' || id >= String(start)) && (end === '+' || id <= String(end));
    return this._stream(stream).filter(([id]) => inRange(id)).slice(0, count);
  }

  async xlen(stream) { return this._stream(stream).length; }

  async hset(key, field, value) { this._hash(key).set(String(field), String(value)); return 1; }
  async hget(key, field) { return this._hash(key).get(String(field)) ?? null; }
  async hdel(key, ...fields) { let count = 0; for (const field of fields.flat()) if (this._hash(key).delete(String(field))) count += 1; return count; }

  async zadd(key, score, member) { this._zset(key).set(String(member), Number(score)); return 1; }
  async zrem(key, ...members) { let count = 0; for (const member of members.flat()) if (this._zset(key).delete(String(member))) count += 1; return count; }
  async zcard(key) { return this._zset(key).size; }
  async zrangebyscore(key, min, max, ...args) {
    const low = String(min) === '-inf' ? -Infinity : Number(min);
    const high = String(max) === '+inf' ? Infinity : Number(max);
    let offset = 0;
    let count = Infinity;
    const limitIndex = args.findIndex((value) => String(value).toUpperCase() === 'LIMIT');
    if (limitIndex >= 0) { offset = Number(args[limitIndex + 1]); count = Number(args[limitIndex + 2]); }
    if (args[0]?.LIMIT) { offset = Number(args[0].LIMIT.offset || 0); count = Number(args[0].LIMIT.count || Infinity); }
    return Array.from(this._zset(key).entries())
      .filter(([, score]) => score >= low && score <= high)
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .slice(offset, offset + count)
      .map(([member]) => member);
  }

  _value(key) {
    const normalized = String(key);
    const entry = this.values.get(normalized);
    if (!entry) return null;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.values.delete(normalized);
      return null;
    }
    return entry;
  }

  async get(key) {
    return this._value(key)?.value ?? null;
  }

  async set(key, value, ...args) {
    let nx = false;
    let ttlMs = 0;
    if (args.length === 1 && args[0] && typeof args[0] === 'object') {
      nx = args[0].NX === true || args[0].nx === true;
      ttlMs = Number(args[0].PX ?? args[0].px ?? 0);
    } else {
      for (let index = 0; index < args.length; index += 1) {
        const token = String(args[index]).toUpperCase();
        if (token === 'NX') nx = true;
        if (token === 'PX') ttlMs = Number(args[++index] || 0);
      }
    }
    if (nx && this._value(key)) return null;
    this.values.set(String(key), {
      value: String(value),
      expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0,
    });
    return 'OK';
  }

  async del(...keys) {
    let count = 0;
    for (const key of keys.flat()) if (this.values.delete(String(key))) count += 1;
    return count;
  }

  async unlink(...keys) { return this.del(...keys); }

  async pexpire(key, ttlMs) {
    const entry = this._value(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + Number(ttlMs);
    return 1;
  }

  async eval(script, numberOfKeys, ...args) {
    const keys = args.slice(0, Number(numberOfKeys));
    const argv = args.slice(Number(numberOfKeys));

    if (String(script).includes("decoded.state ~= 'pending'")) {
      const currentRaw = await this.get(keys[0]);
      if (!currentRaw) return 0;
      const current = JSON.parse(currentRaw);
      if (current.state !== 'pending' || current.owner !== String(argv[0])) return 0;
      if (String(script).includes("redis.call('SET'")) {
        await this.set(keys[0], argv[1], 'PX', argv[2]);
        return 1;
      }
      if (argv[1] === 'DEL') return this.del(keys[0]);
      if (argv[1] === 'PEXPIRE') return this.pexpire(keys[0], argv[2]);
      return 0;
    }

    const [scheduleKey, payloadKey, stream] = keys;
    const [now, limit, maxLength] = argv;
    const ids = await this.zrangebyscore(scheduleKey, '-inf', now, 'LIMIT', 0, limit);
    const output = [];
    for (const id of ids) {
      const payload = await this.hget(payloadKey, id);
      if (payload != null) {
        output.push(await this.xadd(stream, 'MAXLEN', '~', maxLength, '*', 'job', payload));
        await this.hdel(payloadKey, id);
      }
      await this.zrem(scheduleKey, id);
    }
    return output;
  }

  agePending(stream, groupName, id, milliseconds) {
    const pending = this._group(stream, groupName).pending.get(String(id));
    if (pending) pending.deliveredAt = Date.now() - Number(milliseconds);
  }
}

module.exports = { FakeRedis };
