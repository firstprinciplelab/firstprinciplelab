'use strict';

// src/redis/utils/json-stringify-worker.js
import { parentPort } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
import { performance } from 'node:perf_hooks';

if (!parentPort) {
  throw new Error('json-stringify-worker must be run in a Worker thread');
}

const JSON_STRINGIFY_WORKER_PROTOCOL_VERSION = 1;

const OMIT = Symbol('RAWNODE_JSON_STRINGIFY_OMIT');

const DEFAULT_OPTIONS = Object.freeze({
  strictTypes: false,

  // Preserve current RawNode behavior:
  // JSON.stringify(undefined) => undefined, then worker returns string "undefined".
  undefinedAs: 'undefined', // 'undefined' | 'null' | 'omit' | 'throw'

  functions: 'omit', // 'omit' | 'null' | 'throw'
  symbols: 'omit',   // 'omit' | 'null' | 'throw'

  // Preserve JSON.stringify semantics by default.
  bigint: 'throw',   // 'throw' | 'string' | 'number'
  circular: 'throw', // 'throw' | 'string' | '[Circular]' | 'null'

  buffers: 'default',     // 'default' | 'base64' | 'array'
  typedArrays: 'default', // 'default' | 'base64' | 'array'
  arrayBuffers: 'default', // 'default' | 'base64' | 'array'

  maps: 'default', // 'default' | 'object' | 'entries'
  sets: 'default', // 'default' | 'array'

  errors: 'default', // 'default' | 'object' | 'message'

  maxDepth: 0,
  maxOutputBytes: 64 * 1024 * 1024,

  includeStack: false,
  diagnostics: false,
});

const MAX_ERROR_MESSAGE_CHARS = 512;
const MAX_STACK_CHARS = 4096;

class JsonStringifyWorkerError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = options.name || 'JsonStringifyWorkerError';
    this.code = options.code || 'JSON_STRINGIFY_INTERNAL_ERROR';
    this.bytes = options.bytes;
    this.valueKind = options.valueKind;
  }
}

function isObjectMessage(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidId(id) {
  return typeof id === 'string' || typeof id === 'number';
}

function toBooleanLike(value, fallback = false) {
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  if (value === false || value === 0 || value === '0' || value === 'false') return false;
  return fallback;
}

function toSafeInteger(value, fallback, min = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.floor(n);
}

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function normalizeOptions(raw) {
  if (raw == null) return DEFAULT_OPTIONS;

  if (!isObjectMessage(raw)) {
    throw new JsonStringifyWorkerError('Worker options must be an object when provided', {
      code: 'JSON_STRINGIFY_BAD_MESSAGE',
    });
  }

  return {
    strictTypes: raw.strictTypes === true,

    undefinedAs: oneOf(raw.undefinedAs, ['undefined', 'null', 'omit', 'throw'], DEFAULT_OPTIONS.undefinedAs),

    functions: oneOf(raw.functions, ['omit', 'null', 'throw'], DEFAULT_OPTIONS.functions),
    symbols: oneOf(raw.symbols, ['omit', 'null', 'throw'], DEFAULT_OPTIONS.symbols),

    bigint: oneOf(raw.bigint, ['throw', 'string', 'number'], DEFAULT_OPTIONS.bigint),
    circular: oneOf(raw.circular, ['throw', 'string', '[Circular]', 'null'], DEFAULT_OPTIONS.circular),

    buffers: oneOf(raw.buffers, ['default', 'base64', 'array'], DEFAULT_OPTIONS.buffers),
    typedArrays: oneOf(raw.typedArrays, ['default', 'base64', 'array'], DEFAULT_OPTIONS.typedArrays),
    arrayBuffers: oneOf(raw.arrayBuffers, ['default', 'base64', 'array'], DEFAULT_OPTIONS.arrayBuffers),

    maps: oneOf(raw.maps, ['default', 'object', 'entries'], DEFAULT_OPTIONS.maps),
    sets: oneOf(raw.sets, ['default', 'array'], DEFAULT_OPTIONS.sets),

    errors: oneOf(raw.errors, ['default', 'object', 'message'], DEFAULT_OPTIONS.errors),

    maxDepth: toSafeInteger(raw.maxDepth, DEFAULT_OPTIONS.maxDepth, 0),
    maxOutputBytes: toSafeInteger(raw.maxOutputBytes, DEFAULT_OPTIONS.maxOutputBytes, 0),

    includeStack: raw.includeStack === true,
    diagnostics: raw.diagnostics === true || raw.metrics === true,
  };
}

function wantsDiagnostics(options) {
  return options.diagnostics === true;
}

function startTimer(options) {
  return wantsDiagnostics(options) ? performance.now() : 0;
}

function durationMs(options, startedAt) {
  return wantsDiagnostics(options) && startedAt ? (performance.now() - startedAt) : undefined;
}

function truncateMessage(message) {
  const s = String(message || '');
  return s.length <= MAX_ERROR_MESSAGE_CHARS
    ? s
    : `${s.slice(0, MAX_ERROR_MESSAGE_CHARS)}…`;
}

function makeError(code, message, extra = {}) {
  return new JsonStringifyWorkerError(message, {
    code,
    name: extra.name || 'JsonStringifyWorkerError',
    bytes: extra.bytes,
    valueKind: extra.valueKind,
  });
}

function classifyNativeStringifyError(err) {
  const message = String(err?.message || '');

  if (/circular|cyclic/i.test(message)) return 'JSON_STRINGIFY_CIRCULAR';
  if (/bigint/i.test(message)) return 'JSON_STRINGIFY_BIGINT';

  return 'JSON_STRINGIFY_ERROR';
}

function valueKind(value) {
  if (value === null) return 'null';
  if (Buffer.isBuffer(value)) return 'buffer';
  if (value instanceof ArrayBuffer) return 'arraybuffer';
  if (ArrayBuffer.isView(value)) return value.constructor?.name || 'typedarray';
  if (value instanceof Map) return 'map';
  if (value instanceof Set) return 'set';
  if (value instanceof Date) return 'date';
  if (value instanceof Error) return 'error';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function safePostMessage(message, transferList) {
  try {
    if (transferList) parentPort.postMessage(message, transferList);
    else parentPort.postMessage(message);
    return true;
  } catch {
    return false;
  }
}

function serializeError(id, err, options, extra = {}) {
  const code = err?.code || extra.code || 'JSON_STRINGIFY_INTERNAL_ERROR';
  const error = {
    message: truncateMessage(err?.message || String(err)),
    name: err?.name || 'Error',
  };

  if (options?.includeStack && err?.stack) {
    error.stack = String(err.stack).slice(0, MAX_STACK_CHARS);
  } else {
    // Preserve old pool compatibility: `error.stack` exists, but keep it empty unless enabled.
    error.stack = '';
  }

  const out = {
    id: isValidId(id) ? id : null,
    ok: 0,
    code,
    error,
  };

  if (extra.bytes !== undefined) out.bytes = extra.bytes;
  if (extra.durationMs !== undefined) out.durationMs = extra.durationMs;
  if (extra.valueKind !== undefined) out.valueKind = extra.valueKind;
  if (wantsDiagnostics(options)) out.version = JSON_STRINGIFY_WORKER_PROTOCOL_VERSION;

  return out;
}

function postFailure(id, err, options = DEFAULT_OPTIONS, extra = {}) {
  safePostMessage(serializeError(id, err, options, extra));
}

function postTextSuccess(id, text, options, extra = {}) {
  if (!wantsDiagnostics(options)) {
    safePostMessage({ id, ok: 1, text });
    return;
  }

  safePostMessage({
    id,
    ok: 1,
    text,
    bytes: extra.bytes,
    durationMs: extra.durationMs,
    version: JSON_STRINGIFY_WORKER_PROTOCOL_VERSION,
    output: 'text',
    valueKind: extra.valueKind,
  });
}

function postBufferSuccess(id, text, bytes, options, extra = {}) {
  // Transfer safety:
  // - Never transfer Buffer.allocUnsafe() output because it may use Node's shared pool.
  // - Never transfer Redis parser-backed Buffers.
  // - Only transfer this dedicated response buffer created with allocUnsafeSlow().
  const buf = Buffer.allocUnsafeSlow(bytes);
  buf.write(text, 0, bytes, 'utf8');

  const message = {
    id,
    ok: 1,
    ab: buf.buffer,
    off: buf.byteOffset,
    len: buf.byteLength,
  };

  if (wantsDiagnostics(options)) {
    message.bytes = bytes;
    message.durationMs = extra.durationMs;
    message.version = JSON_STRINGIFY_WORKER_PROTOCOL_VERSION;
    message.output = 'buffer';
    message.valueKind = extra.valueKind;
  }

  const ok = safePostMessage(message, [buf.buffer]);

  if (!ok) {
    postFailure(
      id,
      makeError('JSON_STRINGIFY_TRANSFER_FAILED', 'Failed to transfer JSON stringify output buffer', {
        bytes,
        valueKind: extra.valueKind,
      }),
      options,
      {
        bytes,
        durationMs: extra.durationMs,
        valueKind: extra.valueKind,
      },
    );
  }
}

function postPong(id, options, startedAt) {
  const message = {
    id,
    ok: true,
    type: 'pong',
    version: JSON_STRINGIFY_WORKER_PROTOCOL_VERSION,
  };

  const d = durationMs(options, startedAt);
  if (d !== undefined) message.durationMs = d;

  safePostMessage(message);
}

function isDefaultFastPath(options) {
  return (
    options.strictTypes === false &&
    options.undefinedAs === 'undefined' &&
    options.functions === 'omit' &&
    options.symbols === 'omit' &&
    options.bigint === 'throw' &&
    options.circular === 'throw' &&
    options.buffers === 'default' &&
    options.typedArrays === 'default' &&
    options.arrayBuffers === 'default' &&
    options.maps === 'default' &&
    options.sets === 'default' &&
    options.errors === 'default' &&
    options.maxDepth === 0
  );
}

function assertOutputSize(bytes, options, kind) {
  if (options.maxOutputBytes > 0 && bytes > options.maxOutputBytes) {
    throw makeError(
      'JSON_STRINGIFY_OUTPUT_TOO_LARGE',
      `JSON stringify output exceeds maxOutputBytes (${bytes} > ${options.maxOutputBytes})`,
      { bytes, valueKind: kind },
    );
  }
}

function stringifyUndefinedTopLevel(options) {
  if (options.undefinedAs === 'throw') {
    throw makeError('JSON_STRINGIFY_UNSUPPORTED_VALUE', 'Top-level undefined is not allowed');
  }
  if (options.undefinedAs === 'null') return 'null';

  // Preserve old RawNode behavior for both "undefined" and top-level "omit".
  return 'undefined';
}

function stringifyUnsupportedTopLevel(type, options) {
  if (type === 'function' && options.functions === 'throw') {
    throw makeError('JSON_STRINGIFY_UNSUPPORTED_VALUE', 'Top-level function is not allowed');
  }
  if (type === 'symbol' && options.symbols === 'throw') {
    throw makeError('JSON_STRINGIFY_UNSUPPORTED_VALUE', 'Top-level symbol is not allowed');
  }

  if ((type === 'function' && options.functions === 'null') || (type === 'symbol' && options.symbols === 'null')) {
    return 'null';
  }

  // Preserve old RawNode behavior:
  // JSON.stringify(function(){}) and JSON.stringify(Symbol()) return undefined,
  // then the worker publishes string "undefined".
  return 'undefined';
}

function handlePrimitive(value, options, inArray = false, topLevel = false) {
  if (value === undefined) {
    if (topLevel) return stringifyUndefinedTopLevel(options);

    if (options.undefinedAs === 'throw') {
      throw makeError('JSON_STRINGIFY_UNSUPPORTED_VALUE', 'Undefined value is not allowed');
    }
    if (options.undefinedAs === 'null') return null;
    if (options.undefinedAs === 'omit') return inArray ? null : OMIT;

    return 'undefined';
  }

  const t = typeof value;

  if (t === 'function') {
    if (topLevel) return stringifyUnsupportedTopLevel('function', options);
    if (options.functions === 'throw' || options.strictTypes) {
      throw makeError('JSON_STRINGIFY_UNSUPPORTED_VALUE', 'Function value is not allowed');
    }
    if (options.functions === 'null') return null;
    return inArray ? null : OMIT;
  }

  if (t === 'symbol') {
    if (topLevel) return stringifyUnsupportedTopLevel('symbol', options);
    if (options.symbols === 'throw' || options.strictTypes) {
      throw makeError('JSON_STRINGIFY_UNSUPPORTED_VALUE', 'Symbol value is not allowed');
    }
    if (options.symbols === 'null') return null;
    return inArray ? null : OMIT;
  }

  if (t === 'bigint') {
    if (options.bigint === 'string') return value.toString();
    if (options.bigint === 'number') return Number(value);

    throw makeError('JSON_STRINGIFY_BIGINT', 'BigInt value is not JSON-serializable by default');
  }

  return value;
}

function bufferToArray(buf) {
  const out = new Array(buf.length);
  for (let i = 0; i < buf.length; i++) out[i] = buf[i];
  return out;
}

function encodeBinary(buf, mode) {
  if (mode === 'base64') return buf.toString('base64');
  if (mode === 'array') return bufferToArray(buf);
  return buf;
}

function normalizeAdvanced(value, options) {
  const seen = new WeakSet();

  const visit = (input, depth, inArray, topLevel) => {
    const primitive = handlePrimitive(input, options, inArray, topLevel);
    if (primitive !== input) return primitive;

    if (input === null || typeof input !== 'object') return input;

    if (options.maxDepth > 0 && depth > options.maxDepth) {
      throw makeError(
        'JSON_STRINGIFY_UNSUPPORTED_VALUE',
        `JSON value exceeds maxDepth (${depth} > ${options.maxDepth})`,
        { valueKind: valueKind(input) },
      );
    }

    if (seen.has(input)) {
      if (options.circular === 'throw') {
        throw makeError('JSON_STRINGIFY_CIRCULAR', 'Circular structure is not JSON-serializable by default');
      }
      if (options.circular === 'null') return null;
      return '[Circular]';
    }

    if (Buffer.isBuffer(input)) {
      return encodeBinary(input, options.buffers);
    }

    if (input instanceof ArrayBuffer) {
      return encodeBinary(Buffer.from(input), options.arrayBuffers);
    }

    if (ArrayBuffer.isView(input)) {
      const buf = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
      return encodeBinary(buf, options.typedArrays);
    }

    if (input instanceof Date) {
      return input.toJSON();
    }

    if (input instanceof Error) {
      if (options.errors === 'message') return input.message;
      if (options.errors === 'object') {
        const out = {
          name: input.name,
          message: input.message,
        };
        if (options.includeStack && input.stack) out.stack = input.stack;
        return out;
      }
      return input;
    }

    if (input instanceof Map) {
      if (options.maps === 'entries') {
        seen.add(input);
        const entries = [];
        for (const [k, v] of input.entries()) {
          entries.push([
            visit(k, depth + 1, true, false),
            visit(v, depth + 1, true, false),
          ]);
        }
        seen.delete(input);
        return entries;
      }

      if (options.maps === 'object') {
        seen.add(input);
        const obj = Object.create(null);
        for (const [k, v] of input.entries()) {
          const nk = typeof k === 'string' ? k : String(k);
          const nv = visit(v, depth + 1, false, false);
          if (nv !== OMIT) obj[nk] = nv;
        }
        seen.delete(input);
        return obj;
      }

      return input;
    }

    if (input instanceof Set) {
      if (options.sets === 'array') {
        seen.add(input);
        const arr = [];
        for (const v of input.values()) {
          const nv = visit(v, depth + 1, true, false);
          arr.push(nv === OMIT ? null : nv);
        }
        seen.delete(input);
        return arr;
      }

      return input;
    }

    // Preserve custom toJSON behavior, but after handling Buffer/Error/Map/Set ourselves.
    if (typeof input.toJSON === 'function') {
      const next = input.toJSON();
      return visit(next, depth + 1, inArray, false);
    }

    seen.add(input);

    if (Array.isArray(input)) {
      const arr = new Array(input.length);
      for (let i = 0; i < input.length; i++) {
        const nv = visit(input[i], depth + 1, true, false);
        arr[i] = nv === OMIT ? null : nv;
      }
      seen.delete(input);
      return arr;
    }

    const proto = Object.getPrototypeOf(input);
    if (options.strictTypes && proto !== Object.prototype && proto !== null) {
      throw makeError(
        'JSON_STRINGIFY_UNSUPPORTED_VALUE',
        `Unsupported object type in strict mode: ${input.constructor?.name || 'Object'}`,
        { valueKind: valueKind(input) },
      );
    }

    const out = Object.create(null);
    for (const key of Object.keys(input)) {
      const nv = visit(input[key], depth + 1, false, false);
      if (nv !== OMIT) out[key] = nv;
    }

    seen.delete(input);
    return out;
  };

  return visit(value, 0, false, true);
}

function safeStringify(value, options = DEFAULT_OPTIONS) {
  const kind = valueKind(value);

  if (value === undefined) return stringifyUndefinedTopLevel(options);

  if (typeof value === 'function') return stringifyUnsupportedTopLevel('function', options);
  if (typeof value === 'symbol') return stringifyUnsupportedTopLevel('symbol', options);

  try {
    if (isDefaultFastPath(options)) {
      const out = JSON.stringify(value);
      return out === undefined ? 'undefined' : out;
    }

    const normalized = normalizeAdvanced(value, options);
    if (normalized === OMIT) return 'undefined';

    const out = JSON.stringify(normalized);
    return out === undefined ? 'undefined' : out;
  } catch (err) {
    if (err instanceof JsonStringifyWorkerError) throw err;

    throw makeError(
      classifyNativeStringifyError(err),
      err?.message || 'JSON stringify failed',
      {
        name: err?.name || 'Error',
        valueKind: kind,
      },
    );
  }
}

parentPort.on('message', (msg) => {
  let id = null;
  let options = DEFAULT_OPTIONS;
  let startedAt = 0;
  let bytes;
  let kind;

  try {
    if (!isObjectMessage(msg)) {
      throw makeError('JSON_STRINGIFY_BAD_MESSAGE', 'JSON stringify worker message must be an object');
    }

    id = msg.id;

    if (!isValidId(id)) {
      throw makeError('JSON_STRINGIFY_MISSING_ID', 'JSON stringify worker message is missing a valid id');
    }

    options = normalizeOptions(msg.options);
    startedAt = startTimer(options);

    if (msg.type === 'ping') {
      postPong(id, options, startedAt);
      return;
    }

    const toBuffer = toBooleanLike(msg.toBuffer, false);

    kind = valueKind(msg.value);

    const text = safeStringify(msg.value, options);
    bytes = Buffer.byteLength(text, 'utf8');

    assertOutputSize(bytes, options, kind);

    const d = durationMs(options, startedAt);

    if (toBuffer) {
      postBufferSuccess(id, text, bytes, options, {
        durationMs: d,
        valueKind: kind,
      });
      return;
    }

    postTextSuccess(id, text, options, {
      bytes,
      durationMs: d,
      valueKind: kind,
    });
  } catch (err) {
    postFailure(id, err, options, {
      bytes,
      durationMs: durationMs(options, startedAt),
      valueKind: kind,
    });
  } finally {
    // Keep the worker GC-friendly. Do not retain msg/value/text/buffer globally.
    void msg;
  }
});
