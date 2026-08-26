// src/live/src/protocol/LiveProtocol.js
'use strict';

import { randomUUID } from 'node:crypto';
import { assertPayloadLimit, isPlainObject } from '../security/payload.js';

export const LIVE_PROTOCOL_VERSION = 3;
export const LIVE_PROTOCOL_MIN_VERSION = 1;
export const LIVE_PROTOCOL_SUPPORTED_VERSIONS = Object.freeze([3, 2, 1]);

export const LIVE_DELIVERY_STATE = Object.freeze({
  NOT_ADMITTED: 'notAdmitted',
  QUEUED: 'queued',
  SENT: 'sent',
  WRITTEN: 'written',
  POSSIBLY_EXECUTED: 'possiblyExecuted',
  ACCEPTED: 'accepted',
  ACKNOWLEDGED: 'acknowledged',
  REJECTED: 'rejected',
  SUPERSEDED: 'superseded',
  CANCELLED: 'cancelled',
  OUTCOME_UNKNOWN: 'outcomeUnknown',
});

export const LIVE_CAPABILITY = Object.freeze({
  VERSION_NEGOTIATION: 'version-negotiation',
  CAPABILITY_NEGOTIATION: 'capability-negotiation',
  DELIVERY_STATES: 'delivery-states',
  IDEMPOTENT_ACTIONS: 'idempotent-actions',
  ACTION_STATUS: 'action-status',
  ORDERED_ACTIONS: 'ordered-actions',
  STALE_REVISION_DETECTION: 'stale-revision-detection',
  RESUME: 'resume',
  CANCELLATION: 'cancellation',
  LEGACY_TUPLES: 'legacy-tuples',
  SIGNED_SNAPSHOTS: 'signed-snapshots',
  BROWSER_CONTROL_PLANE: 'browser-control-plane',
  OWNERSHIP_AWARE_PATCHES: 'ownership-aware-patches',
  REACTIVE_LOCAL_STATE: 'reactive-local-state',
  SAFE_BROWSER_COMMANDS: 'safe-browser-commands',
  ACTION_BATCHING: 'action-batching',
  STREAMING_COLLECTIONS: 'streaming-collections',
  OPTIMISTIC_TRANSACTIONS: 'optimistic-transactions',
  OFFLINE_RECONCILIATION: 'offline-reconciliation',
  MULTI_TAB_COORDINATION: 'multi-tab-coordination',
  LIVE_FORMS: 'live-forms',
  LIVE_UPLOADS: 'live-uploads',
  COMPONENT_TREES: 'component-trees',
  TYPED_PROPS: 'typed-props',
  TARGETED_CHILD_PATCHES: 'targeted-child-patches',
  SIGNED_CHILD_SNAPSHOTS: 'signed-child-snapshots',
});

export const LIVE_PACKET = Object.freeze({
  HELLO: 'live:hello',
  HELLO_ACK: 'live:hello_ack',
  RESUME: 'live:resume',
  RESUME_RESULT: 'live:resume_result',
  CANCEL: 'live:cancel',
  ACTION_STATUS: 'live:action_status',
  PING: 'ping',
  JOIN: 'join',
  LEAVE: 'leave',
  DISPATCH_SIGNAL: 'dispatch_signal',
  NAVIGATE: 'navigate',
  LIVE_ACTION: 'live_action',
  LIVE_BATCH: 'live_batch',
  LIVE_RESPONSE: 'live_response',
  ACK: 'ack',
  PONG: 'pong',
  ERROR: 'error',
});

const TYPE_ALIASES = Object.freeze({
  action: LIVE_PACKET.LIVE_ACTION,
  liveAction: LIVE_PACKET.LIVE_ACTION,
  'live:action': LIVE_PACKET.LIVE_ACTION,
  batch: LIVE_PACKET.LIVE_BATCH,
  liveBatch: LIVE_PACKET.LIVE_BATCH,
  'live:batch': LIVE_PACKET.LIVE_BATCH,
  signal: LIVE_PACKET.DISPATCH_SIGNAL,
  dispatchSignal: LIVE_PACKET.DISPATCH_SIGNAL,
  hello: LIVE_PACKET.HELLO,
  resume: LIVE_PACKET.RESUME,
  cancel: LIVE_PACKET.CANCEL,
  actionStatus: LIVE_PACKET.ACTION_STATUS,
});

export class LiveProtocolError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = 'LiveProtocolError';
    this.code = options.code || 'LIVE_PROTOCOL_ERROR';
    this.status = options.status || 400;
    this.retryable = options.retryable === true;
    this.details = options.details || null;
  }
}

export function packetId(prefix = 'lp') {
  try { return `${prefix}_${randomUUID()}`; }
  catch { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`; }
}

export function normalizePacketType(type) {
  const value = String(type || '').trim();
  return TYPE_ALIASES[value] || value;
}

export function normalizeCapabilities(value) {
  const input = Array.isArray(value) ? value : value == null ? [] : [value];
  return Array.from(new Set(input.map((entry) => String(entry || '').trim()).filter(Boolean))).sort();
}

export function encodeLivePacket(type, payload = null, meta = {}) {
  const version = normalizeVersion(meta.protocolVersion ?? meta.v, LIVE_PROTOCOL_VERSION);
  return {
    v: version,
    protocolVersion: version,
    id: meta.id || packetId('lp'),
    type: normalizePacketType(type),
    payload,
    meta: {
      sentAt: Date.now(),
      ...(isPlainObject(meta) ? meta : {}),
      v: undefined,
      protocolVersion: undefined,
    },
  };
}

export function tupleLivePacket(type, payload = null) {
  return [normalizePacketType(type), payload];
}

export function normalizeLivePacket(input, options = {}) {
  const maxBytes = Number(options.maxBytes || 0);
  if (maxBytes > 0) assertPayloadLimit(input, maxBytes, 'live packet');

  if (Array.isArray(input)) {
    if (input.length < 1) throw new LiveProtocolError('Empty tuple packet', { code: 'LIVE_PACKET_EMPTY' });
    return Object.freeze({
      v: 1,
      protocolVersion: 1,
      id: packetId('legacy'),
      type: normalizePacketType(input[0]),
      payload: input.length > 1 ? input[1] : null,
      meta: Object.freeze({
        legacy: true,
        transport: options.transport || null,
        receivedAt: Date.now(),
      }),
    });
  }

  if (!isPlainObject(input)) {
    throw new LiveProtocolError('Packet must be an object or protocol tuple', { code: 'LIVE_PACKET_INVALID' });
  }

  const type = normalizePacketType(input.type || input.event || input.name || input.n);
  if (!type) throw new LiveProtocolError('Packet type is required', { code: 'LIVE_PACKET_TYPE_REQUIRED' });

  const hasPayload = Object.prototype.hasOwnProperty.call(input, 'payload');
  const payload = hasPayload ? input.payload : input.data ?? input.d ?? null;
  const version = normalizeVersion(input.protocolVersion ?? input.v, LIVE_PROTOCOL_VERSION);

  return Object.freeze({
    v: version,
    protocolVersion: version,
    id: input.id ? String(input.id) : packetId('lp'),
    type,
    payload,
    meta: Object.freeze({
      ...(isPlainObject(input.meta) ? input.meta : {}),
      transport: options.transport || input.transport || null,
      receivedAt: Date.now(),
    }),
  });
}

export function assertSupportedProtocol(packet, options = {}) {
  const min = normalizeVersion(options.minVersion, LIVE_PROTOCOL_MIN_VERSION);
  const max = normalizeVersion(options.maxVersion, LIVE_PROTOCOL_VERSION);
  const version = normalizeVersion(packet?.protocolVersion ?? packet?.v, NaN);
  if (!Number.isFinite(version) || version < min || version > max) {
    throw new LiveProtocolError(`Unsupported Live protocol version: ${packet?.protocolVersion ?? packet?.v}`, {
      code: 'LIVE_PROTOCOL_UNSUPPORTED',
      status: 426,
      details: { version: packet?.protocolVersion ?? packet?.v, min, max, supported: LIVE_PROTOCOL_SUPPORTED_VERSIONS },
    });
  }
  return true;
}

export function negotiateLiveProtocol(request = {}, options = {}) {
  const serverVersions = normalizeVersions(options.supportedVersions || LIVE_PROTOCOL_SUPPORTED_VERSIONS);
  const clientVersions = normalizeVersions(
    request.supportedVersions || request.versions || [request.protocolVersion ?? request.v ?? 1],
  );
  const version = serverVersions.find((candidate) => clientVersions.includes(candidate));
  if (!version) {
    throw new LiveProtocolError('No mutually supported RawNode Live protocol version.', {
      code: 'LIVE_PROTOCOL_NEGOTIATION_FAILED',
      status: 426,
      details: { serverVersions, clientVersions },
    });
  }

  const serverCapabilities = normalizeCapabilities(options.capabilities || Object.values(LIVE_CAPABILITY));
  const clientCapabilities = normalizeCapabilities(request.capabilities || []);
  const capabilities = clientCapabilities.length
    ? serverCapabilities.filter((capability) => clientCapabilities.includes(capability))
    : version >= 3 ? serverCapabilities : [LIVE_CAPABILITY.LEGACY_TUPLES, LIVE_CAPABILITY.SIGNED_SNAPSHOTS];

  return Object.freeze({
    protocolVersion: version,
    capabilities: Object.freeze(capabilities),
    legacy: version < 3,
  });
}

export function protocolManifest(options = {}) {
  return Object.freeze({
    version: LIVE_PROTOCOL_VERSION,
    minimumVersion: LIVE_PROTOCOL_MIN_VERSION,
    supportedVersions: LIVE_PROTOCOL_SUPPORTED_VERSIONS,
    tupleCompatibility: true,
    types: Object.freeze(Object.values(LIVE_PACKET)),
    capabilities: Object.freeze(Object.values(LIVE_CAPABILITY)),
    deliveryStates: Object.freeze(Object.values(LIVE_DELIVERY_STATE)),
    semantics: Object.freeze({
      delivery: 'at-least-once',
      execution: 'idempotent action identity with deduplicated canonical result',
      exactlyOnce: false,
    }),
    limits: options.limits || null,
  });
}

function normalizeVersion(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function normalizeVersions(value) {
  const list = Array.isArray(value) ? value : [value];
  return Array.from(new Set(list.map((entry) => normalizeVersion(entry, NaN)).filter(Number.isFinite)))
    .sort((left, right) => right - left);
}
