'use strict';

const { byteLength, cloneSafe } = require('../platform/support');

const VALIDATION_PROTOCOL = Object.freeze({
  NAME: 'rawnode.validator',
  VERSION: 1,
  REQUEST: 'validation.request',
  RESPONSE: 'validation.response',
  CANCEL: 'validation.cancel',
  MANIFEST: 'validation.manifest',
});

const VALIDATION_TRANSPORTS = Object.freeze(['http', 'websocket', 'live', 'sdspa', 'tcp', 'udp']);
const VALIDATION_MODES = new Set(['local', 'hybrid', 'authoritative', 'progressive']);

function validateRequestEnvelope(input, options = {}) {
  const maxBytes = Math.max(1024, Number(options.maxBytes || 2 * 1024 * 1024));
  const maxFields = Math.max(1, Number(options.maxFields || 10_000));
  if (!input || typeof input !== 'object' || Array.isArray(input)) return failure('VALIDATION_PROTOCOL_ENVELOPE', 'Validation request must be an object.');
  let bytes;
  try { bytes = byteLength(input); }
  catch { return failure('VALIDATION_PROTOCOL_SERIALIZATION', 'Validation request cannot be serialized.'); }
  if (bytes > maxBytes) return failure('VALIDATION_PROTOCOL_BYTES', `Validation request exceeds ${maxBytes} bytes.`, { bytes, maximum: maxBytes, status: 413 });
  const protocolVersion = Number(input.protocolVersion ?? input.version ?? VALIDATION_PROTOCOL.VERSION);
  if (protocolVersion !== VALIDATION_PROTOCOL.VERSION) return failure('VALIDATION_PROTOCOL_VERSION', `Unsupported validation protocol version [${protocolVersion}].`, { expected: VALIDATION_PROTOCOL.VERSION, actual: protocolVersion, status: 409 });
  const schemaId = String(input.schemaId || input.schema || '').trim();
  if (!schemaId || schemaId.length > 256 || /[\0\r\n]/.test(schemaId)) return failure('VALIDATION_PROTOCOL_SCHEMA', 'A safe schemaId is required.');
  const data = input.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return failure('VALIDATION_PROTOCOL_DATA', 'Validation data must be an object.');
  if (Object.keys(data).length > maxFields) return failure('VALIDATION_PROTOCOL_FIELDS', `Validation data exceeds ${maxFields} top-level fields.`, { status: 413 });
  const mode = String(input.mode || 'authoritative');
  if (!VALIDATION_MODES.has(mode)) return failure('VALIDATION_PROTOCOL_MODE', `Unsupported validation mode [${mode}].`);
  const transport = String(input.transport || options.transport || 'http');
  if (!VALIDATION_TRANSPORTS.includes(transport)) return failure('VALIDATION_PROTOCOL_TRANSPORT', `Unsupported validation transport [${transport}].`);
  const fieldMask = Array.isArray(input.fieldMask) ? [...new Set(input.fieldMask.map(String).filter(Boolean))] : [];
  if (fieldMask.length > maxFields) return failure('VALIDATION_PROTOCOL_FIELD_MASK', `Validation field mask exceeds ${maxFields} fields.`, { status: 413 });
  return {
    ok: true,
    value: Object.freeze({
      protocol: VALIDATION_PROTOCOL.NAME,
      protocolVersion,
      type: String(input.type || VALIDATION_PROTOCOL.REQUEST),
      operationId: String(input.operationId || input.requestId || `validation-${Date.now()}`),
      requestId: input.requestId == null ? null : String(input.requestId),
      schemaId,
      schemaBuildId: input.schemaBuildId == null ? null : String(input.schemaBuildId),
      revision: Number.isSafeInteger(Number(input.revision)) ? Number(input.revision) : 0,
      mode,
      transport,
      locale: input.locale == null ? null : String(input.locale),
      tenantId: input.tenantId == null ? null : String(input.tenantId),
      teamId: input.teamId == null ? null : String(input.teamId),
      deadlineMs: Number.isFinite(Number(input.deadlineMs)) ? Math.max(0, Number(input.deadlineMs)) : null,
      fieldMask: Object.freeze(fieldMask),
      capabilities: Object.freeze(Array.isArray(input.capabilities) ? [...new Set(input.capabilities.map(String))] : []),
      data,
      meta: cloneSafe(input.meta || {}),
      bytes,
    }),
  };
}

function createResponseEnvelope(request, result, options = {}) {
  const value = typeof result?.toJSON === 'function' ? result.toJSON() : cloneSafe(result);
  return Object.freeze({
    protocol: VALIDATION_PROTOCOL.NAME,
    protocolVersion: VALIDATION_PROTOCOL.VERSION,
    type: VALIDATION_PROTOCOL.RESPONSE,
    operationId: request.operationId,
    requestId: request.requestId,
    schemaId: request.schemaId,
    schemaBuildId: options.schemaBuildId || value?.schemaBuildId || value?.buildId || null,
    revision: request.revision,
    authority: options.authority || value?.authority || 'authoritative',
    valid: Boolean(value?.isValid ?? value?.valid),
    result: value,
    retryable: options.retryable === true,
    serverTiming: options.serverTiming || null,
    generatedAt: new Date().toISOString(),
  });
}

function failure(code, message, details = {}) { return { ok: false, error: Object.assign(new Error(message), { code, status: details.status || 400, details }) }; }

module.exports = { VALIDATION_PROTOCOL, VALIDATION_TRANSPORTS, validateRequestEnvelope, createResponseEnvelope };
