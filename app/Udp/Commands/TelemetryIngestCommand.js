'use strict';

import { UdpCommandDefinition } from '#udp/studio/index.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export default class TelemetryIngestCommand extends UdpCommandDefinition {
  static id = 'telemetry.ingest';
  static version = '1.0.0';
  static path = 'telemetry.ingest';
  static reliability = 'reliable';
  static response = 'required';
  static correlation = 'required';
  static replay = 'reject';
  static delivery = 'session-reliable';
  static maxPayloadBytes = 64 * 1_024;
  static maxResponseBytes = 8 * 1_024;
  static timeoutMs = 10_000;
  static concurrency = 128;
  static mutates = true;
  static codec = 'bson';
  static middleware = Object.freeze([
    'udp.peer.validated',
    'udp.encryption.required',
    'udp.authenticate-device',
    'udp.resolve-tenant',
    'udp.telemetry.rate-limit',
    'udp.trace',
  ]);
  static auth = 'udp-device';
  static ability = 'telemetry.ingest';
  static idempotency = Object.freeze({
    enabled: true,
    key: 'operationId',
    ttlMs: 24 * 60 * 60 * 1_000,
  });
  static security = Object.freeze({
    validatedPeer: true,
    encryption: 'required',
    antiAmplification: true,
  });
  static durability = Object.freeze({
    enabled: true,
    required: false,
    stream: 'rawnode:udp:telemetry',
    deadLetterStream: 'rawnode:udp:telemetry:dead',
    maxAttempts: 5,
  });
  static overflow = Object.freeze({
    strategy: 'defer-to-durable-channel',
    volatile: false,
  });
  static dependencies = Object.freeze([
    'contract:telemetry.payload',
    'reliability:telemetry.reliability',
    'handshake:device.handshake',
    'encryption:device.encryption',
    'durability:telemetry.durable',
  ]);

  static schema(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, message: 'Telemetry payload must be an object.' };
    }
    const operationId = String(payload.operationId || '').trim();
    const deviceId = String(payload.deviceId || '').trim();
    if (!operationId || operationId.length > 128) {
      return { ok: false, message: 'operationId is required and must not exceed 128 characters.' };
    }
    if (!deviceId || deviceId.length > 128) {
      return { ok: false, message: 'deviceId is required and must not exceed 128 characters.' };
    }
    if (!payload.readings || typeof payload.readings !== 'object' || Array.isArray(payload.readings)) {
      return { ok: false, message: 'readings must be an object.' };
    }
    const keys = Object.keys(payload.readings);
    if (keys.length > 128 || keys.some((key) => BLOCKED_KEYS.has(key))) {
      return { ok: false, message: 'readings contains too many or unsafe properties.' };
    }
    return { ok: true };
  }
}
