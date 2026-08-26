'use strict';

import TcpDefinition from './TcpDefinition.js';
import {
  deepFreeze,
  normalizeEvent,
  projectDiagnostic,
  uniqueStrings,
} from '../support/index.js';

const KINDS = new Set(['rpc', 'event']);
const DIRECTIONS = new Set([
  'client-to-server',
  'server-to-client',
]);
const ACK_MODES = new Set([
  'none',
  'optional',
  'required',
]);
const CODECS = new Set([
  'object',
  'json',
  'bson',
  'buffer',
  'binary',
  'custom',
]);
const BACKPRESSURE = new Set([
  'inherit',
  'reject',
  'drop-volatile',
  'drop-oldest',
  'coalesce',
  'disconnect',
  'pause-ingress',
  'defer-to-durable-stream',
]);

function positive(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0
    ? number
    : fallback;
}

function nonNegative(value, fallback = 0) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0
    ? number
    : fallback;
}

function normalizeMethod(value) {
  const method = String(value || 'POST').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_-]{0,31}$/.test(method)) {
    throw new TypeError(`Invalid TCP RPC method [${method}].`);
  }
  return method;
}

function normalizePath(value) {
  const route = String(value || '').trim();
  if (!route.startsWith('/') || route.includes('\0')) {
    throw new TypeError(`Invalid TCP RPC path [${route}].`);
  }
  return route.replace(/\/{2,}/g, '/');
}

function describeSchema(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'function') return value.name || 'function';
  return projectDiagnostic(value);
}

export class TcpOperationDefinition extends TcpDefinition {
  static kind = 'operation';
  static operationKind = 'event';
  static direction = 'client-to-server';
  static method = null;
  static path = null;
  static event = null;

  static acknowledgement = Object.freeze({
    mode: 'optional',
    timeoutMs: 5_000,
  });

  static maxPayloadBytes = 1024 * 1024;
  static maxResponseBytes = 1024 * 1024;
  static timeoutMs = 30_000;
  static concurrency = 0;
  static middleware = Object.freeze([]);
  static auth = false;
  static ability = null;
  static abilityResource = null;
  static schema = null;
  static responseSchema = null;
  static variables = Object.freeze({});
  static mutates = false;
  static codec = 'object';

  static idempotency = Object.freeze({
    required: false,
    ttlMs: 0,
    key: 'operationId',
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
  });

  static backpressure = Object.freeze({
    strategy: 'inherit',
    maxBufferedBytes: 0,
    maxQueuedMessages: 0,
    volatile: false,
  });

  static client = Object.freeze({
    required: true,
    handler: null,
    module: null,
  });

  static describe() {
    const base = super.describe();
    const operationKind = String(this.operationKind || 'event');
    const direction = String(this.direction || 'client-to-server');

    if (!KINDS.has(operationKind)) {
      throw new TypeError(
        `Unsupported TCP operation kind [${operationKind}].`,
      );
    }

    if (!DIRECTIONS.has(direction)) {
      throw new TypeError(
        `Unsupported TCP operation direction [${direction}].`,
      );
    }

    if (operationKind === 'rpc' && direction !== 'client-to-server') {
      throw new TypeError(
        'TCP RPC operations must be client-to-server.',
      );
    }

    const mode = String(
      this.acknowledgement?.mode
      || (direction === 'server-to-client' ? 'none' : 'optional'),
    );

    if (!ACK_MODES.has(mode)) {
      throw new TypeError(
        `Unsupported TCP acknowledgement mode [${mode}].`,
      );
    }

    const codec = String(this.codec || 'object').toLowerCase();
    if (!CODECS.has(codec)) {
      throw new TypeError(`Unsupported TCP codec [${codec}].`);
    }

    const strategy = String(
      this.backpressure?.strategy || 'inherit',
    );
    if (!BACKPRESSURE.has(strategy)) {
      throw new TypeError(
        `Unsupported TCP backpressure strategy [${strategy}].`,
      );
    }

    return deepFreeze({
      ...base,
      kind: this.kind === 'operation' ? operationKind : base.kind,
      operationKind,
      direction,
      method: operationKind === 'rpc'
        ? normalizeMethod(this.method)
        : null,
      path: operationKind === 'rpc'
        ? normalizePath(this.path)
        : null,
      event: operationKind === 'event'
        ? normalizeEvent(this.event)
        : null,
      acknowledgement: {
        mode,
        timeoutMs: mode === 'none'
          ? 0
          : positive(this.acknowledgement?.timeoutMs, 5_000),
      },
      maxPayloadBytes: positive(
        this.maxPayloadBytes,
        1024 * 1024,
      ),
      maxResponseBytes: positive(
        this.maxResponseBytes,
        1024 * 1024,
      ),
      timeoutMs: positive(this.timeoutMs, 30_000),
      concurrency: nonNegative(this.concurrency, 0),
      middleware: uniqueStrings(this.middleware),
      auth: this.auth || false,
      ability: this.ability == null
        ? null
        : String(this.ability),
      abilityResource: projectDiagnostic(this.abilityResource),
      schema: describeSchema(this.schema),
      responseSchema: describeSchema(this.responseSchema),
      variables: projectDiagnostic(this.variables || {}),
      mutates: this.mutates === true,
      codec,
      idempotency: {
        required: this.idempotency?.required === true,
        ttlMs: nonNegative(this.idempotency?.ttlMs, 0),
        key: String(this.idempotency?.key || 'operationId'),
      },
      durability: {
        enabled: this.durability?.enabled === true,
        required: this.durability?.required === true,
        stream: this.durability?.stream == null
          ? null
          : String(this.durability.stream),
        deadLetterStream: this.durability?.deadLetterStream == null
          ? null
          : String(this.durability.deadLetterStream),
        maxAttempts: positive(this.durability?.maxAttempts, 5),
      },
      recovery: {
        enabled: this.recovery?.enabled === true,
        required: this.recovery?.required === true,
        ttlMs: nonNegative(this.recovery?.ttlMs, 0),
        maximumOperations: nonNegative(
          this.recovery?.maximumOperations,
          0,
        ),
      },
      backpressure: {
        strategy,
        maxBufferedBytes: nonNegative(
          this.backpressure?.maxBufferedBytes,
          0,
        ),
        maxQueuedMessages: nonNegative(
          this.backpressure?.maxQueuedMessages,
          0,
        ),
        volatile: this.backpressure?.volatile === true,
      },
      client: {
        required: this.client?.required !== false,
        handler: this.client?.handler == null
          ? null
          : String(this.client.handler),
        module: this.client?.module == null
          ? null
          : String(this.client.module),
      },
    });
  }

  static registerServer(router, handler = null) {
    if (!router) {
      throw new TypeError(
        'A RawNode TcpRouterAdapter or TcpRouteFacade is required.',
      );
    }

    const contract = this.describe();

    if (
      contract.direction === 'client-to-server'
      && !handler
    ) {
      throw new TypeError(
        `TCP operation [${contract.id}] requires a server handler.`,
      );
    }

    let route;

    if (contract.direction === 'server-to-client') {
      if (typeof router.outbound !== 'function') {
        return Object.freeze({
          declarative: true,
          operation: contract,
        });
      }

      route = router.outbound(
        contract.event,
        {
          name: contract.id,
          ack: contract.acknowledgement,
          maxPayloadBytes: contract.maxPayloadBytes,
          tags: contract.tags,
          metadata: {
            tcpStudio: true,
            contractVersion: contract.version,
          },
        },
      );
    } else if (contract.operationKind === 'rpc') {
      route = router.rpc(
        contract.method,
        contract.path,
        handler,
      );
    } else {
      route = router.event(contract.event, handler);
    }

    if (!route || typeof route !== 'object') return route;

    route
      .name?.(contract.id)
      ?.ack?.(contract.acknowledgement)
      ?.maxPayload?.(contract.maxPayloadBytes)
      ?.timeout?.(contract.timeoutMs)
      ?.concurrency?.(contract.concurrency)
      ?.tags?.(...contract.tags)
      ?.meta?.({
        tcpStudio: true,
        operationId: contract.id,
        contractVersion: contract.version,
        direction: contract.direction,
        maxResponseBytes: contract.maxResponseBytes,
        codec: contract.codec,
        idempotency: contract.idempotency,
        durability: contract.durability,
        recovery: contract.recovery,
        backpressure: contract.backpressure,
        ...contract.metadata,
      });

    if (contract.middleware.length) {
      route.middleware?.(...contract.middleware);
    }
    if (contract.auth) route.auth?.(contract.auth);
    if (contract.ability) {
      route.can?.(contract.ability, contract.abilityResource);
    }
    if (this.schema) route.schema?.(this.schema);

    return route;
  }
}

export default TcpOperationDefinition;
