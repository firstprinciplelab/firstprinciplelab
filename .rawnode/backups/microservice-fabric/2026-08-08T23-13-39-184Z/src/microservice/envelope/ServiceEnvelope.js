'use strict';

import { ContractViolationError, DeadlineExceededError } from '../errors/MicroserviceError.js';
import { createServiceContext } from '../context/ServiceContext.js';
import { deepFreeze, estimateBytes, normalizeIdentifier, randomId } from '../support/safe.js';

export const SERVICE_ENVELOPE_SCHEMA = 'rawnode.microservice.envelope/v1';
export const SERVICE_ENVELOPE_BYTES = Symbol.for('rawnode.microservice.envelope.bytes');

export function createServiceEnvelope(input = {}, options = {}) {
  const service = normalizeIdentifier(input.service, 'Envelope service');
  const operation = normalizeIdentifier(input.operation, 'Envelope operation');
  const now = Number(options.now || Date.now());
  const context = createServiceContext({ ...input, service, operation });
  const timeoutMs = Number(input.timeoutMs || options.timeoutMs || 15_000);
  const deadlineAt = Number(input.deadlineAt || context.deadlineAt || (now + timeoutMs));
  if (deadlineAt <= now) throw new DeadlineExceededError('The microservice deadline elapsed before dispatch.', { service, operation });
  const payloadBytes = estimateBytes(input.payload);
  const metadata = Object.freeze({ ...(input.metadata || {}) });
  const metadataBytes = estimateBytes(metadata);
  const envelope = {
    schema: SERVICE_ENVELOPE_SCHEMA,
    id: String(input.id || context.messageId || randomId('msg')),
    requestId: context.requestId,
    correlationId: context.correlationId,
    causationId: context.causationId,
    service,
    operation,
    kind: String(input.kind || 'command'),
    version: String(input.version || '1.0.0'),
    contractHash: input.contractHash || null,
    sourceService: input.sourceService || context.sourceService || null,
    tenantId: context.tenantId,
    principal: context.principal,
    idempotencyKey: input.idempotencyKey || context.idempotencyKey || null,
    attempt: Math.max(1, Number(input.attempt || context.attempt || 1)),
    createdAt: now,
    deadlineAt,
    expiresAt: Number(input.expiresAt || deadlineAt),
    traceparent: context.trace.traceparent,
    tracestate: context.trace.tracestate,
    baggage: context.trace.baggage,
    replyTo: input.replyTo || null,
    contentType: input.contentType || 'application/json',
    payload: input.payload,
    metadata,
    signature: input.signature || null,
  };
  Object.defineProperty(envelope, SERVICE_ENVELOPE_BYTES, {
    value: Object.freeze({ payloadBytes, metadataBytes }),
    enumerable: false,
    configurable: false,
    writable: false,
  });
  validateServiceEnvelope(envelope, { ...options, trustByteMetadata: true });
  return deepFreeze(envelope);
}

export function validateServiceEnvelope(envelope, options = {}) {
  if (!envelope || typeof envelope !== 'object') throw new ContractViolationError('Microservice envelope must be an object.', { code: 'MICROSERVICE_ENVELOPE_INVALID' });
  if (envelope.schema !== SERVICE_ENVELOPE_SCHEMA) throw new ContractViolationError(`Unsupported envelope schema '${envelope.schema}'.`, { code: 'MICROSERVICE_ENVELOPE_SCHEMA_INVALID' });
  normalizeIdentifier(envelope.service, 'Envelope service'); normalizeIdentifier(envelope.operation, 'Envelope operation');
  if (!envelope.id || !envelope.requestId || !envelope.correlationId) throw new ContractViolationError('Microservice envelope identifiers are incomplete.', { code: 'MICROSERVICE_ENVELOPE_IDS_REQUIRED' });
  const now = Number(options.now || Date.now());
  if (Number(envelope.deadlineAt) <= now) throw new DeadlineExceededError('Microservice envelope deadline exceeded.', { service: envelope.service, operation: envelope.operation });
  const cachedBytes = options.trustByteMetadata === true
    ? envelope[SERVICE_ENVELOPE_BYTES]
    : null;
  const payloadBytes = cachedBytes?.payloadBytes ?? estimateBytes(envelope.payload);
  const metadataBytes = cachedBytes?.metadataBytes ?? estimateBytes(envelope.metadata);
  if (payloadBytes > Number(options.maxPayloadBytes || 8 * 1024 * 1024)) throw new ContractViolationError('Microservice payload exceeds the configured limit.', { code: 'MICROSERVICE_PAYLOAD_TOO_LARGE', status: 413, details: { payloadBytes } });
  if (metadataBytes > Number(options.maxMetadataBytes || 64 * 1024)) throw new ContractViolationError('Microservice metadata exceeds the configured limit.', { code: 'MICROSERVICE_METADATA_TOO_LARGE', status: 413, details: { metadataBytes } });
  return true;
}

export function envelopeSigningPayload(envelope, signatureOverride = null) {
  const { signature, ...payload } = envelope;
  const source = signatureOverride || signature;
  return {
    ...payload,
    signature: source ? {
      algorithm: String(source.algorithm || ''),
      keyId: String(source.keyId || ''),
      signedAt: Number(source.signedAt || 0),
    } : null,
  };
}

export default createServiceEnvelope;
