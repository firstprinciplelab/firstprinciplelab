'use strict';

import UdpDefinition from './UdpDefinition.js';
import {
  deepFreeze,
  normalizeDatagramPath,
  projectDiagnostic,
  uniqueStrings,
} from '../support/index.js';

const OPERATION_KINDS = new Set([
  'datagram',
  'command',
  'query',
  'event',
  'broadcast',
]);
const DIRECTIONS = new Set(['client-to-server', 'server-to-client']);
const RELIABILITY = new Set(['reliable', 'unreliable', 'inherited']);
const RESPONSE = new Set(['none', 'optional', 'required']);
const CORRELATION = new Set(['preserve', 'required', 'none']);
const REPLAY = new Set(['transport', 'allow', 'reject']);
const DELIVERY = new Set(['best-effort', 'session-reliable', 'durable-after-admission']);
const ENCRYPTION = new Set(['inherit', 'required', 'forbidden']);
const CODECS = new Set(['auto', 'legacy-json', 'json', 'bson', 'buffer', 'binary', 'custom']);
const OVERFLOW = new Set([
  'inherit',
  'reject',
  'drop-volatile',
  'drop-oldest-volatile',
  'coalesce',
  'disconnect-peer',
  'expire-session',
  'defer-to-durable-channel',
]);

function positive(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function nonNegative(value, fallback = 0) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : fallback;
}

function describeSchema(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'function') return value.name || 'function';
  return projectDiagnostic(value);
}

function select(value, supported, label) {
  const normalized = String(value || '').trim();
  if (!supported.has(normalized)) {
    throw new TypeError(`Unsupported ${label} [${normalized}].`);
  }
  return normalized;
}

function responseOf(Definition) {
  /*
   * Compatibility: older prototypes used an acknowledgement object copied
   * from WebSocket/TCP definitions. UDP's canonical contract is response(),
   * but accepting the old shape keeps application definitions non-breaking.
   */
  if (
    Object.hasOwn(Definition, 'acknowledgement')
    && !Object.hasOwn(Definition, 'response')
  ) {
    const mode = String(Definition.acknowledgement?.mode || 'optional');
    return mode === 'required' || mode === 'none' ? mode : 'optional';
  }
  return Definition.response;
}

function timeoutOf(Definition) {
  if (
    Object.hasOwn(Definition, 'acknowledgement')
    && !Object.hasOwn(Definition, 'timeoutMs')
  ) {
    return Definition.acknowledgement?.timeoutMs;
  }
  return Definition.timeoutMs;
}

function pathOf(Definition) {
  /*
   * `event` remains a supported compatibility alias for existing event-style
   * definitions. New UDP definitions should use `path`.
   */
  return Definition.path ?? Definition.event ?? Definition.route ?? Definition.id;
}

export class UdpOperationDefinition extends UdpDefinition {
  static kind = 'datagram';
  static direction = 'client-to-server';
  static path = null;
  static event = null;
  static reliability = 'inherited';
  static response = 'optional';
  static correlation = 'preserve';
  static replay = 'transport';
  static delivery = 'best-effort';
  static maxPayloadBytes = 64 * 1024;
  static maxResponseBytes = 64 * 1024;
  static timeoutMs = 10_000;
  static concurrency = 0;
  static middleware = Object.freeze([]);
  static auth = false;
  static ability = null;
  static abilityResource = null;
  static schema = null;
  static responseSchema = null;
  static variables = Object.freeze({});
  static mutates = false;
  static codec = 'auto';

  static idempotency = Object.freeze({
    enabled: false,
    key: 'operationId',
    ttlMs: 0,
  });

  static security = Object.freeze({
    validatedPeer: false,
    encryption: 'inherit',
    antiAmplification: true,
  });

  static durability = Object.freeze({
    enabled: false,
    required: false,
    stream: null,
    deadLetterStream: null,
    maxAttempts: 5,
  });

  static recovery = Object.freeze({
    enabled: false,
    required: false,
    ttlMs: 0,
    maximumOperations: 0,
    maximumBytes: 0,
  });

  static overflow = Object.freeze({
    strategy: 'inherit',
    volatile: false,
    coalesceKey: null,
  });

  static client = Object.freeze({
    required: true,
    handler: null,
    module: null,
  });

  static describe() {
    const base = super.describe();
    const kind = select(this.kind, OPERATION_KINDS, 'UDP operation kind');
    const direction = select(this.direction, DIRECTIONS, 'UDP operation direction');
    const reliability = select(this.reliability, RELIABILITY, 'UDP reliability policy');
    const response = select(responseOf(this), RESPONSE, 'UDP response policy');
    const correlation = select(this.correlation, CORRELATION, 'UDP correlation policy');
    const replay = select(this.replay, REPLAY, 'UDP replay policy');
    const delivery = select(this.delivery, DELIVERY, 'UDP delivery semantics');
    const codec = select(String(this.codec || 'auto').toLowerCase(), CODECS, 'UDP codec');
    const encryption = select(this.security?.encryption || 'inherit', ENCRYPTION, 'UDP encryption policy');
    const overflow = select(this.overflow?.strategy || 'inherit', OVERFLOW, 'UDP overflow policy');

    if (kind === 'query' && response !== 'required') {
      throw new TypeError('UDP query definitions require a response.');
    }
    if (direction === 'server-to-client' && this.mutates === true) {
      throw new TypeError('Server-to-client UDP operations cannot be marked mutating.');
    }
    if (reliability === 'unreliable' && delivery !== 'best-effort') {
      throw new TypeError('Unreliable UDP operations must use best-effort delivery.');
    }
    if (delivery === 'durable-after-admission' && this.durability?.enabled !== true) {
      throw new TypeError('Durable-after-admission delivery requires durability.enabled=true.');
    }
    if (this.idempotency?.enabled === true && correlation === 'none') {
      throw new TypeError('Idempotent UDP operations require correlation metadata.');
    }
    if (response === 'required' && correlation === 'none') {
      throw new TypeError('A required UDP response requires correlation metadata.');
    }
    if (response === 'none' && Number(this.maxResponseBytes || 0) > 0 && Object.hasOwn(this, 'maxResponseBytes')) {
      throw new TypeError('UDP operations with response=none cannot declare a positive response limit.');
    }

    const path = normalizeDatagramPath(pathOf(this));
    const maxPayloadBytes = positive(this.maxPayloadBytes, 64 * 1024);
    const maxResponseBytes = response === 'none'
      ? 0
      : nonNegative(this.maxResponseBytes, 64 * 1024);

    return deepFreeze({
      ...base,
      kind,
      operationKind: kind,
      direction,
      path,
      event: path,
      reliability,
      response,
      acknowledgement: {
        mode: response,
        timeoutMs: response === 'none' ? 0 : positive(timeoutOf(this), 10_000),
      },
      correlation,
      replay,
      delivery,
      maxPayloadBytes,
      maxResponseBytes,
      timeoutMs: positive(timeoutOf(this), 10_000),
      concurrency: nonNegative(this.concurrency, 0),
      middleware: uniqueStrings(this.middleware),
      auth: this.auth || false,
      ability: this.ability == null ? null : String(this.ability),
      abilityResource: projectDiagnostic(this.abilityResource),
      schema: describeSchema(this.schema),
      responseSchema: describeSchema(this.responseSchema),
      variables: projectDiagnostic(this.variables || {}),
      mutates: this.mutates === true,
      codec,
      idempotency: {
        enabled: this.idempotency?.enabled === true,
        key: String(this.idempotency?.key || 'operationId'),
        ttlMs: nonNegative(this.idempotency?.ttlMs, 0),
      },
      security: {
        validatedPeer: this.security?.validatedPeer === true,
        encryption,
        antiAmplification: this.security?.antiAmplification !== false,
      },
      durability: {
        enabled: this.durability?.enabled === true,
        required: this.durability?.required === true,
        stream: this.durability?.stream == null ? null : String(this.durability.stream),
        deadLetterStream: this.durability?.deadLetterStream == null
          ? null
          : String(this.durability.deadLetterStream),
        maxAttempts: positive(this.durability?.maxAttempts, 5),
      },
      recovery: {
        enabled: this.recovery?.enabled === true,
        required: this.recovery?.required === true,
        ttlMs: nonNegative(this.recovery?.ttlMs, 0),
        maximumOperations: nonNegative(this.recovery?.maximumOperations, 0),
        maximumBytes: nonNegative(this.recovery?.maximumBytes, 0),
      },
      overflow: {
        strategy: overflow,
        volatile: this.overflow?.volatile === true,
        coalesceKey: this.overflow?.coalesceKey == null
          ? null
          : String(this.overflow.coalesceKey),
      },
      client: {
        required: this.client?.required !== false,
        handler: this.client?.handler == null ? null : String(this.client.handler),
        module: this.client?.module == null ? null : String(this.client.module),
      },
    });
  }

  static registerServer(router, handler = null) {
    if (!router) throw new TypeError('A RawNode UDP route facade is required.');
    const contract = this.describe();
    const metadata = {
      udpStudio: true,
      operationId: contract.id,
      contractVersion: contract.version,
      operationKind: contract.kind,
      direction: contract.direction,
      delivery: contract.delivery,
      codec: contract.codec,
      security: contract.security,
      durability: contract.durability,
      recovery: contract.recovery,
      overflow: contract.overflow,
      ...contract.metadata,
    };

    if (contract.direction === 'server-to-client') {
      return router.outbound(contract.path, {
        name: contract.id,
        reliability: contract.reliability,
        response: contract.response,
        correlation: contract.correlation,
        replay: contract.replay,
        maxPayloadBytes: contract.maxPayloadBytes,
        maxResponseBytes: contract.maxResponseBytes,
        idempotency: contract.idempotency.enabled ? contract.idempotency : null,
        metadata,
        tags: contract.tags,
      });
    }

    if (!handler) {
      throw new TypeError(`UDP operation [${contract.id}] requires a server handler.`);
    }

    const route = router.route(contract.path, handler);
    route
      .name(contract.id)
      .reliability(contract.reliability)
      .response(contract.response)
      .correlation(contract.correlation)
      .replay(contract.replay)
      .maxPayload(contract.maxPayloadBytes)
      .maxResponse(contract.maxResponseBytes)
      .timeout(contract.timeoutMs)
      .concurrency(contract.concurrency)
      .tags(...contract.tags)
      .meta(metadata);

    if (contract.idempotency.enabled) {
      route.idempotent(true, {
        key: contract.idempotency.key,
        ttlMs: contract.idempotency.ttlMs,
      });
    }
    if (contract.middleware.length) route.middleware(...contract.middleware);
    if (contract.auth) route.auth(contract.auth);
    if (contract.ability) route.can(contract.ability, contract.abilityResource);
    if (this.schema) route.schema(this.schema);
    return route;
  }

  static registerClient(router, handler = null) {
    if (!router) throw new TypeError('A RawNode ClientUdpRouter is required.');
    const contract = this.describe();
    const route = contract.direction === 'server-to-client'
      ? router.message(contract.path, handler)
      : router.datagram(contract.path, {
          name: contract.id,
          timeoutMs: contract.timeoutMs,
          maxPayloadBytes: contract.maxPayloadBytes,
          maxResponseBytes: contract.maxResponseBytes,
          reliability: contract.reliability,
          response: contract.response,
          correlation: contract.correlation,
          replay: contract.replay,
          idempotency: contract.idempotency.enabled ? contract.idempotency : null,
          metadata: {
            udpStudio: true,
            contractVersion: contract.version,
            operationKind: contract.kind,
            delivery: contract.delivery,
            codec: contract.codec,
            security: contract.security,
          },
          tags: contract.tags,
        });

    route
      .name(contract.id)
      .timeout(contract.timeoutMs)
      .maxPayload(contract.maxPayloadBytes)
      .maxResponse(contract.maxResponseBytes)
      .reliability(contract.reliability)
      .response(contract.response)
      .correlation(contract.correlation)
      .replay(contract.replay)
      .tags(...contract.tags);

    if (contract.idempotency.enabled) {
      route.idempotent(true, {
        key: contract.idempotency.key,
        ttlMs: contract.idempotency.ttlMs,
      });
    }
    if (contract.middleware.length) route.middleware(...contract.middleware);
    return route;
  }

  static register(router, handler = null) {
    return this.registerServer(router, handler);
  }
}

export default UdpOperationDefinition;
