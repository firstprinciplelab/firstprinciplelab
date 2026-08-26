// src/rawnode-live/src/protocol/LiveProtocol.js
'use strict';

import { randomUUID } from 'node:crypto';
import { assertPayloadLimit, isPlainObject } from '../security/payload.js';

export const LIVE_PROTOCOL_VERSION = 2;

export const LIVE_PACKET = Object.freeze({
  PING: 'ping',
  JOIN: 'join',
  LEAVE: 'leave',
  DISPATCH_SIGNAL: 'dispatch_signal',
  NAVIGATE: 'navigate',
  LIVE_ACTION: 'live_action',
  LIVE_RESPONSE: 'live_response',
  ACK: 'ack',
  PONG: 'pong',
  ERROR: 'error'
});

const TYPE_ALIASES = Object.freeze({
  action: LIVE_PACKET.LIVE_ACTION,
  liveAction: LIVE_PACKET.LIVE_ACTION,
  signal: LIVE_PACKET.DISPATCH_SIGNAL,
  dispatchSignal: LIVE_PACKET.DISPATCH_SIGNAL,
});

export class LiveProtocolError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'LiveProtocolError';
    this.code = options.code || 'LIVE_PROTOCOL_ERROR';
    this.status = options.status || 400;
    this.details = options.details || null;
  }
}

export function packetId(prefix = 'lp') {
  try { return `${prefix}_${randomUUID()}`; } catch { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`; }
}

export function normalizePacketType(type) {
  const t = String(type || '').trim();
  return TYPE_ALIASES[t] || t;
}

export function encodeLivePacket(type, payload = null, meta = {}) {
  return {
    v: LIVE_PROTOCOL_VERSION,
    id: meta.id || packetId('lp'),
    type: normalizePacketType(type),
    payload,
    meta: {
      sentAt: Date.now(),
      ...(meta || {})
    }
  };
}

export function tupleLivePacket(type, payload = null) {
  return [normalizePacketType(type), payload];
}

export function normalizeLivePacket(input, options = {}) {
  const maxBytes = options.maxBytes || 0;
  if (maxBytes > 0) assertPayloadLimit(input, maxBytes, 'live packet');

  if (Array.isArray(input)) {
    if (input.length < 1) throw new LiveProtocolError('Empty tuple packet', { code: 'LIVE_PACKET_EMPTY' });
    return {
      v: 1,
      id: packetId('legacy'),
      type: normalizePacketType(input[0]),
      payload: input.length > 1 ? input[1] : null,
      meta: {
        legacy: true,
        transport: options.transport || null,
        receivedAt: Date.now()
      }
    };
  }

  if (!isPlainObject(input)) {
    throw new LiveProtocolError('Packet must be an object or protocol tuple', { code: 'LIVE_PACKET_INVALID' });
  }

  const type = normalizePacketType(input.type || input.event || input.name || input.n);
  if (!type) throw new LiveProtocolError('Packet type is required', { code: 'LIVE_PACKET_TYPE_REQUIRED' });

  const hasPayload = Object.prototype.hasOwnProperty.call(input, 'payload');
  const payload = hasPayload ? input.payload : input.data ?? input.d ?? null;

  return {
    v: Number.isFinite(Number(input.v)) ? Number(input.v) : LIVE_PROTOCOL_VERSION,
    id: input.id ? String(input.id) : packetId('lp'),
    type,
    payload,
    meta: {
      ...(isPlainObject(input.meta) ? input.meta : {}),
      transport: options.transport || input.transport || null,
      receivedAt: Date.now()
    }
  };
}

export function assertSupportedProtocol(packet, options = {}) {
  const min = options.minVersion || 1;
  const max = options.maxVersion || LIVE_PROTOCOL_VERSION;
  const v = Number(packet?.v || 1);
  if (!Number.isFinite(v) || v < min || v > max) {
    throw new LiveProtocolError(`Unsupported Live protocol version: ${packet?.v}`, {
      code: 'LIVE_PROTOCOL_UNSUPPORTED',
      status: 426,
      details: { version: packet?.v, min, max }
    });
  }
  return true;
}

export function protocolManifest(options = {}) {
  return {
    version: LIVE_PROTOCOL_VERSION,
    tupleCompatibility: true,
    types: Object.values(LIVE_PACKET),
    features: [
      'versioned-envelope',
      'legacy-tuples',
      'signed-snapshots',
      'idempotent-actions',
      'ordered-responses',
      'room-policy',
      'metrics'
    ],
    limits: options.limits || null
  };
}
