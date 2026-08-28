'use strict';

// src/redis/utils/json-worker.js
import { parentPort } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';

if (!parentPort) {
  throw new Error('json-worker must be run in a Worker thread');
}

const JSON_WORKER_PROTOCOL_VERSION = 1;

const DEFAULT_OPTIONS = Object.freeze({
  strictTypes: false,
  allowEmpty: false,
  emptyAsNull: false,
  maxTextBytes: 32 * 1024 * 1024,
  maxDepth: 0,
  includeStack: false,

  // Enable optional bytes/duration/version metadata.
  // Keep false by default so the hot success path stays compact.
  metrics: false,
  diagnostics: false,
});

const MAX_ERROR_MESSAGE_CHARS = 512;

class JsonWorkerError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = options.name || 'JsonWorkerError';
    this.code = options.code || 'JSON_WORKER_INTERNAL_ERROR';
    this.offset = options.offset;
    this.payloadBytes = options.payloadBytes;
  }
}

function isMessageObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidId(id) {
  return typeof id === 'string' || typeof id === 'number';
}

function toBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function toSafeInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function normalizeOptions(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return DEFAULT_OPTIONS;
  }

  return {
    strictTypes: toBoolean(raw.strictTypes, DEFAULT_OPTIONS.strictTypes),
    allowEmpty: toBoolean(raw.allowEmpty, DEFAULT_OPTIONS.allowEmpty),
    emptyAsNull: toBoolean(raw.emptyAsNull, DEFAULT_OPTIONS.emptyAsNull),
    maxTextBytes: toSafeInteger(raw.maxTextBytes, DEFAULT_OPTIONS.maxTextBytes, 0),
    maxDepth: toSafeInteger(raw.maxDepth, DEFAULT_OPTIONS.maxDepth, 0),
    includeStack: toBoolean(raw.includeStack, DEFAULT_OPTIONS.includeStack),
    metrics: toBoolean(raw.metrics, DEFAULT_OPTIONS.metrics),
    diagnostics: toBoolean(raw.diagnostics, DEFAULT_OPTIONS.diagnostics),
  };
}

function wantsDiagnostics(options) {
  return options.metrics === true || options.diagnostics === true;
}

function startTimer(options) {
  return wantsDiagnostics(options) ? performance.now() : 0;
}

function durationMs(options, startedAt) {
  if (!wantsDiagnostics(options) || !startedAt) return undefined;
  return performance.now() - startedAt;
}

function truncateMessage(message) {
  const s = String(message || '');
  if (s.length <= MAX_ERROR_MESSAGE_CHARS) return s;
  return `${s.slice(0, MAX_ERROR_MESSAGE_CHARS)}…`;
}

function extractJsonOffset(err) {
  const message = String(err?.message || '');

  // V8 commonly emits: "Unexpected token ... at position 123"
  let m = /position\s+(\d+)/i.exec(message);
  if (m) return Number(m[1]);

  // Some runtimes may include "column N"; this is less precise but useful.
  m = /column\s+(\d+)/i.exec(message);
  if (m) return Number(m[1]);

  return undefined;
}

function makeError(code, message, extra = {}) {
  return new JsonWorkerError(message, {
    code,
    name: extra.name || 'JsonWorkerError',
    offset: extra.offset,
    payloadBytes: extra.payloadBytes,
  });
}

function safePostMessage(message) {
  try {
    parentPort.postMessage(message);
  } catch {
    // Nothing else is safe to do here. If postMessage itself fails,
    // the parent pool will eventually handle worker failure/timeout.
  }
}

function serializeError(err, options, extra = {}) {
  const code = err?.code || extra.code || 'JSON_WORKER_INTERNAL_ERROR';
  const name = err?.name || 'Error';
  const payloadBytes = extra.payloadBytes ?? err?.payloadBytes;
  const offset = extra.offset ?? err?.offset ?? extractJsonOffset(err);

  const out = {
    id: extra.id ?? null,
    ok: false,
    code,
    error: truncateMessage(err?.message || String(err)),
    name,
  };

  if (payloadBytes !== undefined) {
    out.payloadBytes = payloadBytes;
    out.bytes = payloadBytes;
  }

  if (offset !== undefined && Number.isFinite(Number(offset))) {
    out.offset = Number(offset);
  }

  const d = durationMs(options, extra.startedAt);
  if (d !== undefined) out.durationMs = d;

  if (options.includeStack && err?.stack) {
    out.stack = String(err.stack).slice(0, 4096);
  }

  return out;
}

function postFailure(id, err, options = DEFAULT_OPTIONS, extra = {}) {
  safePostMessage(serializeError(err, options, { ...extra, id }));
}

function postSuccess(id, json, options, extra = {}) {
  if (!wantsDiagnostics(options)) {
    safePostMessage({ id, ok: true, json });
    return;
  }

  safePostMessage({
    id,
    ok: true,
    json,
    bytes: extra.payloadBytes ?? 0,
    durationMs: durationMs(options, extra.startedAt),
    version: JSON_WORKER_PROTOCOL_VERSION,
  });
}

function postPong(id, options, startedAt) {
  const out = {
    id,
    ok: true,
    type: 'pong',
    version: JSON_WORKER_PROTOCOL_VERSION,
  };

  const d = durationMs(options, startedAt);
  if (d !== undefined) out.durationMs = d;

  safePostMessage(out);
}

function byteLengthOfString(text) {
  return Buffer.byteLength(text, 'utf8');
}

function assertTextSize(bytes, options) {
  if (options.maxTextBytes > 0 && bytes > options.maxTextBytes) {
    throw makeError(
      'JSON_PAYLOAD_TOO_LARGE',
      `JSON payload exceeds maxTextBytes (${bytes} > ${options.maxTextBytes})`,
      { payloadBytes: bytes },
    );
  }
}

function handleEmptyText(bytes, options) {
  if (bytes !== 0) return null;

  if (options.emptyAsNull) {
    return { direct: true, json: null, text: '', bytes };
  }

  if (!options.allowEmpty) {
    throw makeError(
      'JSON_TEXT_EMPTY',
      'JSON payload is empty',
      { payloadBytes: bytes },
    );
  }

  // allowEmpty=true means: do not convert or special-case.
  // JSON.parse('') will still produce a normal JSON_PARSE_ERROR.
  return null;
}

function normalizeUnsupportedPayload(payload, options) {
  if (options.strictTypes) {
    throw makeError(
      'JSON_PAYLOAD_UNSUPPORTED',
      `Unsupported JSON payload type: ${typeof payload}`,
    );
  }

  try {
    return String(payload);
  } catch (err) {
    throw makeError(
      'JSON_PAYLOAD_UNSUPPORTED',
      err?.message || 'Unsupported JSON payload',
    );
  }
}

function normalizePayload(payload, options) {
  let text;
  let bytes;

  if (payload == null) {
    text = '';
    bytes = 0;
    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;
    return { direct: false, text, bytes };
  }

  if (typeof payload === 'string') {
    text = payload;
    bytes = byteLengthOfString(text);
    assertTextSize(bytes, options);

    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;

    return { direct: false, text, bytes };
  }

  if (Buffer.isBuffer(payload)) {
    bytes = payload.length;
    assertTextSize(bytes, options);

    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;

    return {
      direct: false,
      text: payload.toString('utf8'),
      bytes,
    };
  }

  if (payload instanceof ArrayBuffer) {
    bytes = payload.byteLength;
    assertTextSize(bytes, options);

    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;

    return {
      direct: false,
      text: Buffer.from(payload).toString('utf8'),
      bytes,
    };
  }

  if (ArrayBuffer.isView(payload)) {
    bytes = payload.byteLength;
    assertTextSize(bytes, options);

    const empty = handleEmptyText(bytes, options);
    if (empty) return empty;

    // Buffer may arrive as Uint8Array through structured clone.
    // Respect byteOffset and byteLength for DataView/typed-array slices.
    return {
      direct: false,
      text: Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).toString('utf8'),
      bytes,
    };
  }

  text = normalizeUnsupportedPayload(payload, options);
  bytes = byteLengthOfString(text);
  assertTextSize(bytes, options);

  const empty = handleEmptyText(bytes, options);
  if (empty) return empty;

  return { direct: false, text, bytes };
}

function assertMaxDepth(value, maxDepth) {
  if (!maxDepth || maxDepth <= 0) return;

  if (value === null || typeof value !== 'object') return;

  const stack = [{ value, depth: 1 }];

  while (stack.length > 0) {
    const item = stack.pop();

    if (item.depth > maxDepth) {
      throw makeError(
        'JSON_MAX_DEPTH_EXCEEDED',
        `JSON payload exceeds maxDepth (${item.depth} > ${maxDepth})`,
      );
    }

    const current = item.value;
    if (current === null || typeof current !== 'object') continue;

    const nextDepth = item.depth + 1;

    if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i++) {
        const child = current[i];
        if (child !== null && typeof child === 'object') {
          stack.push({ value: child, depth: nextDepth });
        }
      }
      continue;
    }

    for (const key in current) {
      if (!Object.prototype.hasOwnProperty.call(current, key)) continue;
      const child = current[key];
      if (child !== null && typeof child === 'object') {
        stack.push({ value: child, depth: nextDepth });
      }
    }
  }
}

function parseJsonText(text, options, payloadBytes) {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw makeError(
      'JSON_PARSE_ERROR',
      err?.message || 'JSON parse failed',
      {
        name: err?.name || 'SyntaxError',
        offset: extractJsonOffset(err),
        payloadBytes,
      },
    );
  }
}

parentPort.on('message', (msg) => {
  let id = null;
  let options = DEFAULT_OPTIONS;
  let startedAt = 0;
  let payloadBytes;

  try {
    if (!isMessageObject(msg)) {
      throw makeError(
        'JSON_WORKER_BAD_MESSAGE',
        'JSON worker message must be an object',
      );
    }

    id = msg.id;
    options = normalizeOptions(msg.options);
    startedAt = startTimer(options);

    if (!isValidId(id)) {
      throw makeError(
        'JSON_WORKER_MISSING_ID',
        'JSON worker message is missing a valid id',
      );
    }

    if (msg.type === 'ping') {
      postPong(id, options, startedAt);
      return;
    }

    const normalized = normalizePayload(msg.payload, options);
    payloadBytes = normalized.bytes;

    const json = normalized.direct
      ? normalized.json
      : parseJsonText(normalized.text, options, payloadBytes);

    if (options.maxDepth > 0) {
      assertMaxDepth(json, options.maxDepth);
    }

    postSuccess(id, json, options, {
      payloadBytes,
      startedAt,
    });
  } catch (err) {
    postFailure(id, err, options, {
      payloadBytes,
      startedAt,
    });
  } finally {
    // Keep this frame GC-friendly: no module-level retention of msg/payload/text/json.
    void msg;
  }
});
