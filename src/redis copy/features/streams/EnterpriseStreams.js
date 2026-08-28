'use strict';
// src/redis/features/streams/EnterpriseStreams.js
export class DeadLetterManager {
  constructor(streams, stream, options = {}) {
    this.streams = streams;
    this.stream = stream;
    this.sourceStream = options.sourceStream;
  }

  list(options = {}) {
    return this.streams.range(this.stream, options.start || '-', options.end || '+', { count: options.count || 100 });
  }

  async replay(options = {}) {
    const entries = await this.list(options);
    const replayed = [];
    const failed = [];
    for (const entry of entries || []) {
      try {
        const fields = entry.fields || entry.message || entry[1] || {};
        const source = options.target || fields.sourceStream || this.sourceStream;
        if (!source) throw new Error('Dead-letter replay requires a target stream.');
        const payload = fields.payload ? JSON.parse(String(fields.payload)) : fields;
        const id = await this.streams.add(source, '*', payload, options.add || {});
        replayed.push({ deadLetterId: entry.id || entry[0], id, target: source });
        if (options.delete !== false) await this.streams.del(this.stream, [entry.id || entry[0]]);
      } catch (error) {
        failed.push({ entry, error });
        if (options.failFast) throw error;
      }
    }
    return { replayed, failed };
  }
}

export class DelayedStreamQueue {
  constructor(client, streams, name, options = {}) {
    this.client = client;
    this.streams = streams;
    this.name = name;
    this.tag = options.hashTag || name;
    this.scheduleKey = options.scheduleKey || `rawnode:queue:{${this.tag}}:${name}:scheduled`;
    this.payloadKey = options.payloadKey || `rawnode:queue:{${this.tag}}:${name}:payloads`;
    this.stream = options.stream || `rawnode:queue:{${this.tag}}:${name}:stream`;
  }

  async dispatch(payload, options = {}) {
    const id = options.id || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const availableAt = Number(options.at || (Date.now() + Number(options.delayMs || 0)));
    const encoded = JSON.stringify({ id, payload, attempts: 0, createdAt: Date.now(), meta: options.meta || null });
    const result = await this.client.pipeline([
      ['HSET', this.payloadKey, id, encoded],
      ['ZADD', this.scheduleKey, availableAt, id],
    ]);
    return { id, availableAt, result };
  }

  async promote(options = {}) {
    const now = Number(options.now || Date.now());
    const limit = Math.max(1, Number(options.limit || 100));
    const script = `
local ids = redis.call('zrangebyscore', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, ARGV[2])
local out = {}
for _, id in ipairs(ids) do
  local payload = redis.call('hget', KEYS[2], id)
  if payload then
    local xid = redis.call('xadd', KEYS[3], '*', 'jobId', id, 'payload', payload, 'promotedAt', ARGV[1])
    table.insert(out, xid)
    redis.call('hdel', KEYS[2], id)
  end
  redis.call('zrem', KEYS[1], id)
end
return out`;
    return this.client.sendCommand(['EVAL', script, 3, this.scheduleKey, this.payloadKey, this.stream, now, limit]);
  }

  process(options, handler) {
    return this.streams.process({ stream: this.stream, ...options }, async (message, context) => {
      const payloadRaw = message.fields?.payload;
      const envelope = payloadRaw ? JSON.parse(String(payloadRaw)) : message.fields;
      return handler(envelope.payload, { ...context, job: envelope, message });
    });
  }
}

export class EnterpriseStreams {
  constructor(client, streams) {
    this.client = client;
    this.streams = streams;
  }

  deadLetters(stream, options = {}) { return new DeadLetterManager(this.streams, stream, options); }
  delayedQueue(name, options = {}) { return new DelayedStreamQueue(this.client, this.streams, name, options); }

  async lag(stream, group) {
    const [length, groups, pending] = await Promise.all([
      this.streams.len(stream),
      this.streams.infoGroups(stream),
      this.streams.pendingSummary(stream, group),
    ]);
    const groupInfo = Array.isArray(groups)
      ? groups.find((entry) => String(entry.name || entry[1]) === String(group)) || null
      : null;
    return {
      stream,
      group,
      length: Number(length || 0),
      pending,
      groupInfo,
      lag: Number(groupInfo?.lag ?? groupInfo?.['lag'] ?? 0),
      lastDeliveredId: groupInfo?.['last-delivered-id'] || groupInfo?.lastDeliveredId || null,
    };
  }
}

export default EnterpriseStreams;
