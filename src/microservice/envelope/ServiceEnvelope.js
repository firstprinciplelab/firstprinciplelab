'use strict';

import { ContractViolationError, DeadlineExceededError } from '../errors/MicroserviceError.js';
import { createServiceContext } from '../context/ServiceContext.js';
import { deepFreeze, estimateBytes, normalizeIdentifier, randomId } from '../support/safe.js';

export const SERVICE_ENVELOPE_SCHEMA = 'rawnode.microservice.envelope/v1';
export const SERVICE_ENVELOPE_BYTES = Symbol.for('rawnode.microservice.envelope.bytes');

export function createServiceEnvelope(input = {}, options = {}) {
  const service = normalizeIdentifier(input.service, 'Envelope service');
  const operation = normalizeIdentifier(input.operation, 'Envelope operation');
  const now = finiteTimestamp(options.now, Date.now());
  const context = createServiceContext({ ...input, service, operation });
  const timeoutMs = positiveNumber(input.timeoutMs ?? options.timeoutMs, 15_000);
  const deadlineAt = finiteTimestamp(input.deadlineAt ?? context.deadlineAt, now + timeoutMs);
  if (deadlineAt <= now) {
    throw new DeadlineExceededError('The microservice deadline elapsed before dispatch.', { service, operation });
  }

  const messageId = String(input.messageId || input.id || context.messageId || randomId('msg'));
  const attempt = positiveInteger(input.attempt ?? context.attempt, 1);
  // One stable logical identity plus one deterministic wire-attempt identity.
  const attemptId = String(input.attemptId || `${messageId}:${attempt}`);
  const operationVersion = String(input.operationVersion || input.version || '1.0.0');
  const serviceVersion = input.serviceVersion == null ? null : String(input.serviceVersion);
  const payloadBytes = estimateBytes(input.payload);
  const metadata = Object.freeze({ ...(input.metadata || {}) });
  const metadataBytes = estimateBytes(metadata);

  const envelope = {
    schema: SERVICE_ENVELOPE_SCHEMA,
    id: messageId,
    messageId,
    attemptId,
    requestId: String(input.requestId || context.requestId || randomId('req')),
    correlationId: String(input.correlationId || context.correlationId || randomId('corr')),
    causationId: input.causationId || context.causationId || null,
    service,
    operation,
    kind: String(input.kind || 'command'),
    // `version` remains the v1 operation-version alias.
    version: operationVersion,
    serviceVersion,
    operationVersion,
    contractHash: input.contractHash || null,
    sourceService: input.sourceService || context.sourceService || null,
    tenantId: input.tenantId ?? context.tenantId ?? null,
    principal: input.principal ?? context.principal ?? null,
    idempotencyKey: input.idempotencyKey || context.idempotencyKey || null,
    attempt,
    createdAt: now,
    deadlineAt,
    expiresAt: finiteTimestamp(input.expiresAt, deadlineAt),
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
  if (!envelope || typeof envelope !== 'object') {
    throw new ContractViolationError('Microservice envelope must be an object.', { code: 'MICROSERVICE_ENVELOPE_INVALID' });
  }
  if (envelope.schema !== SERVICE_ENVELOPE_SCHEMA) {
    throw new ContractViolationError(`Unsupported envelope schema '${envelope.schema}'.`, { code: 'MICROSERVICE_ENVELOPE_SCHEMA_INVALID' });
  }

  normalizeIdentifier(envelope.service, 'Envelope service');
  normalizeIdentifier(envelope.operation, 'Envelope operation');
  if (!nonEmpty(envelope.id) || !nonEmpty(envelope.requestId) || !nonEmpty(envelope.correlationId)) {
    throw new ContractViolationError('Microservice envelope identifiers are incomplete.', { code: 'MICROSERVICE_ENVELOPE_IDS_REQUIRED' });
  }
  if (envelope.messageId != null && String(envelope.messageId) !== String(envelope.id)) {
    throw new ContractViolationError('Microservice envelope messageId must match its stable id.', { code: 'MICROSERVICE_ENVELOPE_MESSAGE_ID_MISMATCH' });
  }
  if (options.requireAttemptIdentity === true && !nonEmpty(envelope.attemptId)) {
    throw new ContractViolationError('Microservice envelope attemptId is required.', { code: 'MICROSERVICE_ATTEMPT_ID_REQUIRED' });
  }
  if (envelope.attemptId != null && !nonEmpty(envelope.attemptId)) {
    throw new ContractViolationError('Microservice envelope attemptId is invalid.', { code: 'MICROSERVICE_ENVELOPE_ATTEMPT_ID_INVALID' });
  }
  if (!Number.isSafeInteger(Number(envelope.attempt)) || Number(envelope.attempt) < 1) {
    throw new ContractViolationError('Microservice envelope attempt must be a positive safe integer.', { code: 'MICROSERVICE_ENVELOPE_ATTEMPT_INVALID' });
  }

  const createdAt = Number(envelope.createdAt);
  if (!Number.isFinite(createdAt) || createdAt <= 0) {
    throw new ContractViolationError('Microservice envelope createdAt is invalid.', { code: 'MICROSERVICE_ENVELOPE_CREATED_AT_INVALID' });
  }
  const now = finiteTimestamp(options.now, Date.now());
  const deadlineAt = Number(envelope.deadlineAt);
  if (options.requireDeadline === true && (!Number.isFinite(deadlineAt) || deadlineAt <= 0)) {
    throw new ContractViolationError('Microservice envelope deadline is required.', { code: 'MICROSERVICE_DEADLINE_REQUIRED' });
  }
  if (Number.isFinite(deadlineAt) && deadlineAt <= now) {
    throw new DeadlineExceededError('Microservice envelope deadline exceeded.', { service: envelope.service, operation: envelope.operation });
  }
  if (Number.isFinite(deadlineAt) && Number(envelope.expiresAt) < deadlineAt) {
    throw new ContractViolationError('Microservice envelope expiry cannot precede its deadline.', { code: 'MICROSERVICE_ENVELOPE_EXPIRY_INVALID' });
  }
  if (options.requireContractHash === true && !nonEmpty(envelope.contractHash)) {
    throw new ContractViolationError('Microservice envelope contract hash is required.', { code: 'MICROSERVICE_CONTRACT_HASH_REQUIRED' });
  }
  if (options.requireServiceVersion === true && !nonEmpty(envelope.serviceVersion)) {
    throw new ContractViolationError('Microservice envelope service version is required.', { code: 'MICROSERVICE_SERVICE_VERSION_REQUIRED' });
  }
  if (options.requireOperationVersion === true && !nonEmpty(envelope.operationVersion || envelope.version)) {
    throw new ContractViolationError('Microservice envelope operation version is required.', { code: 'MICROSERVICE_OPERATION_VERSION_REQUIRED' });
  }

  const cachedBytes = options.trustByteMetadata === true ? envelope[SERVICE_ENVELOPE_BYTES] : null;
  const payloadBytes = cachedBytes?.payloadBytes ?? estimateBytes(envelope.payload);
  const metadataBytes = cachedBytes?.metadataBytes ?? estimateBytes(envelope.metadata);
  if (payloadBytes > Number(options.maxPayloadBytes || 8 * 1024 * 1024)) {
    throw new ContractViolationError('Microservice payload exceeds the configured limit.', {
      code: 'MICROSERVICE_PAYLOAD_TOO_LARGE', status: 413, details: { payloadBytes },
    });
  }
  if (metadataBytes > Number(options.maxMetadataBytes || 64 * 1024)) {
    throw new ContractViolationError('Microservice metadata exceeds the configured limit.', {
      code: 'MICROSERVICE_METADATA_TOO_LARGE', status: 413, details: { metadataBytes },
    });
  }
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

function finiteTimestamp(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : Number(fallback);
}
function positiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : Number(fallback);
}
function positiveInteger(value, fallback) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : Number(fallback);
}
function nonEmpty(value) { return value != null && String(value).trim().length > 0; }

export default createServiceEnvelope;
