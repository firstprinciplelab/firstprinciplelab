'use strict';
// src/redis/protocol/ProtocolDemultiplexer.js
import { Buffer } from 'node:buffer';

function asString(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

export class ProtocolDemultiplexer {
  constructor(options = {}) {
    this.emit = typeof options.emit === 'function' ? options.emit : () => {};
    this.onInvalidation = typeof options.onInvalidation === 'function' ? options.onInvalidation : null;
    this.onPubSub = typeof options.onPubSub === 'function' ? options.onPubSub : null;
    this.pendingAttributes = null;
    this.metrics = { replies: 0, pushes: 0, attributes: 0, invalidations: 0, pubsubPushes: 0 };
  }

  route(frame) {
    if (frame && typeof frame === 'object' && frame.type === 'attribute') {
      this.metrics.attributes++;
      this.pendingAttributes = frame.attributes || null;
      return { kind: 'reply', value: frame.data, attributes: this._takeAttributes(frame.attributes) };
    }

    if (frame && typeof frame === 'object' && frame.type === 'push') {
      this.metrics.pushes++;
      this._routePush(frame.data);
      return { kind: 'push', value: frame.data };
    }

    this.metrics.replies++;
    return { kind: 'reply', value: frame, attributes: this._takeAttributes(null) };
  }

  _takeAttributes(inline) {
    const attributes = inline || this.pendingAttributes;
    this.pendingAttributes = null;
    return attributes || null;
  }

  _routePush(data) {
    const list = Array.isArray(data) ? data : [data];
    const type = asString(list[0]).toLowerCase();

    if (type === 'invalidate') {
      this.metrics.invalidations++;
      const keys = Array.isArray(list[1]) ? list[1] : list.slice(1);
      try { this.onInvalidation?.(keys); } catch {}
      this.emit('tracking:invalidate', { keys });
      return;
    }

    if (['message', 'pmessage', 'smessage', 'subscribe', 'psubscribe', 'ssubscribe', 'unsubscribe', 'punsubscribe', 'sunsubscribe'].includes(type)) {
      this.metrics.pubsubPushes++;
      try { this.onPubSub?.(list); } catch {}
      this.emit('pubsub:push', { type, data: list });
      return;
    }

    this.emit('push', { type, data: list });
  }

  snapshot() {
    return { ...this.metrics, hasPendingAttributes: this.pendingAttributes != null };
  }
}
