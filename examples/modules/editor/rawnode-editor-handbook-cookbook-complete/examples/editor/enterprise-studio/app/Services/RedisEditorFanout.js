'use strict';

import { randomUUID } from 'node:crypto';

function parse(message) {
  if (message == null) return null;
  if (typeof message === 'object' && !Buffer.isBuffer(message)) return message;
  try { return JSON.parse(Buffer.isBuffer(message) ? message.toString('utf8') : String(message)); }
  catch { return null; }
}

export default class RedisEditorFanout {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisEditorFanout requires RawNode Redis.');
    this.redis = redis;
    this.channel = options.channel || 'rawnode:editor:enterprise';
    this.nodeId = options.nodeId || `${process.pid || 0}:${randomUUID()}`;
    this.subscription = null;
  }

  async start(onMessage) {
    if (this.subscription) return this;
    const handler = async (message) => {
      const envelope = parse(message);
      if (!envelope || envelope.nodeId === this.nodeId) return;
      await onMessage?.(envelope);
    };
    this.subscription = await this.redis.subscribe(this.channel, handler, { serial: true });
    await this.subscription?.ready?.();
    return this;
  }

  async publish(event, payload) {
    return this.redis.publish(this.channel, JSON.stringify({
      protocol: 'rawnode.editor.fanout',
      version: 1,
      nodeId: this.nodeId,
      event,
      payload,
      publishedAt: new Date().toISOString(),
    }));
  }

  async close() {
    await this.subscription?.unsubscribe?.();
    this.subscription = null;
  }
}
