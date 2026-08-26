According to a document from **May 19, 2026**, your current target is specifically `src/redis/utils/json-worker.js`: keep it small and worker-focused, preserve the `{ id, payload, options }` request shape and `{ id, ok, json/error }` response shape, support Redis pub/sub JSON payloads, and avoid moving pool-level responsibilities like scheduling, queueing, timeout, cancellation, respawn, and backpressure into the worker.  I also verified the uploaded `json-worker.js`: it currently normalizes payloads with a simple `toUtf8String()`, parses with `JSON.parse()`, and posts either `{ id, ok: true, json }` or `{ id, ok: false, error, code }`. 

A few older uploaded files have expired, but the fresh `json-worker.js`, the new worker brief, `json-pool.js`, and the current Redis source bundle are available enough to produce a precise patch.

---

# 1. **Architectural Diagnosis**

## What the current `json-worker.js` already does well

The current worker is correctly minimal. It uses only Node core modules, runs inside `worker_threads`, supports `string`, `Buffer`, `ArrayBuffer`, and typed-array-like views, and never intentionally blocks the application event loop because parsing happens inside the worker thread. It also preserves the important pool-facing protocol: receive `{ id, payload, options }`, parse, then reply with `{ id, ok: true, json }` or `{ id, ok: false, error, code }`. 

## What is missing for enterprise production use

The current worker does not validate malformed worker messages, does not distinguish missing `id`, empty payload, unsupported payload, too-large payload, parse failure, and internal failure. It also does not normalize worker options, does not support strict mode, does not expose optional parse diagnostics, does not guard max text bytes, does not support optional depth validation, and does not include a ping/protocol-version check for future pool health probes.

## Current payload normalization risks

`toUtf8String(payload)` currently falls back to `String(payload)` for anything unsupported. That preserves compatibility, but it means plain objects, functions, symbols, and odd host objects can silently become strings like `"[object Object]"`, then fail as parse errors instead of being clearly reported as unsupported. Also, `null` / `undefined` currently become `''`, which then fails as malformed JSON, but the error is less precise than `JSON_TEXT_EMPTY`. 

## Current malformed-message risks

The message handler assumes `msg` is object-like and destructures `{ id, payload, options }`. It is wrapped in `try/catch`, so it usually will not crash, but malformed messages are treated as normal parse failures instead of worker protocol failures. The brief specifically asks that the worker treat every incoming message as untrusted and never throw out of the handler. 

## Current error-shape limitations

The current failure response only sends `{ id, ok: false, error, code }`. The requested model wants precise error codes such as `JSON_WORKER_BAD_MESSAGE`, `JSON_WORKER_MISSING_ID`, `JSON_PAYLOAD_UNSUPPORTED`, `JSON_PAYLOAD_TOO_LARGE`, `JSON_TEXT_EMPTY`, `JSON_PARSE_ERROR`, and `JSON_WORKER_INTERNAL_ERROR`, plus safe metadata like `name`, `offset`, and `payloadBytes` without leaking payload contents. 

## Current performance strengths

The hot path is good:

```js
const text = toUtf8String(payload);
const json = JSON.parse(text);
parentPort.postMessage({ id, ok: true, json });
```

That should remain the fast path. The hardened version below preserves that shape and only adds deeper diagnostics when options ask for them.

## What must remain backward-compatible

The worker must remain compatible with `JsonParsePool`, including pool messages shaped like `{ id, payload, options }`, success replies using `json`, failure replies using `error` and `code`, and older snapshots where `ok` could be numeric `1` / `0`. The brief explicitly says the pool owns timeouts, cancellation, respawn, pending maps, overflow behavior, transfer policy, and metrics/snapshot/health. 

---

# 2. **Target Architecture**

## worker bootstrap layer

Validate `parentPort` exists and define protocol constants:

```js
JSON_WORKER_PROTOCOL_VERSION = 1
```

## message validation layer

Treat every message as untrusted. Validate that the message is a non-array object and that `id` is a string or number. Bad messages get structured failure responses and never throw out of the message handler.

## options normalization layer

Normalize only worker-side options:

```js
strictTypes
allowEmpty
emptyAsNull
maxTextBytes
maxDepth
includeStack
metrics
diagnostics
```

Pool-level options remain in `json-pool.js`.

## payload normalization layer

Support:

```txt
string
Buffer
Uint8Array
ArrayBuffer
DataView
typed arrays
null
undefined
empty payloads
unsupported values in compatibility mode
unsupported values in strict mode
```

## JSON parse execution layer

Parse via native `JSON.parse()`. No third-party parsers. Optional `maxDepth` validation runs only when enabled.

## success response layer

Default success shape remains compact:

```js
{ id, ok: true, json }
```

When diagnostics are enabled, include:

```js
bytes
durationMs
version
```

## failure response layer

Failure shape remains compatible:

```js
{ id, ok: false, error, code }
```

The hardened worker also includes safe metadata:

```js
name
offset
payloadBytes
bytes
durationMs
stack // only if includeStack:true
```

## diagnostics layer

Optional metrics only. The normal hot path avoids unnecessary `performance.now()` calls unless `options.metrics` or `options.diagnostics` is enabled.

## pool integration layer

No queueing, timeout, cancellation, or respawn logic is added to the worker. The worker only normalizes payloads, parses JSON, and replies exactly once per valid job.

---

# 3. **Design Principles**

* zero dependencies
* no npm packages
* use only Node core modules
* keep worker focused
* preserve current protocol
* preserve `JsonParsePool` compatibility
* preserve Redis pub/sub safety
* no unbounded memory behavior
* no payload leakage in errors
* no undeclared helpers
* no undeclared properties
* no pseudocode
* keep hot path extremely fast

---

# 4. **Implementation Plan**

## Phase 1 — Replace `json-worker.js`

Replace the current minimal worker with a hardened worker that still preserves the current request/response shape.

## Phase 2 — Keep `json-pool.js` mostly untouched

The worker remains compatible with old and new pool versions. The pool already owns scheduling, pending maps, timeout, cancellation, overflow, and respawn responsibilities.

## Phase 3 — Optional pool error propagation patch

The current older pool handler accepts `ok` and resolves/rejects, but it ignores worker-provided `code`, `name`, `payloadBytes`, and `offset`. The worker does not require a pool change, but an optional small patch improves error fidelity.

## Phase 4 — No `pubsub.js` change required

`subscribeJSON()` and `psubscribeJSON()` continue working because the worker still accepts raw Redis payloads and returns parsed `json`.

## Phase 5 — Testing

Test payload types, malformed messages, missing id, strict mode, empty payloads, payload limit errors, malformed JSON, and pool integration.

---

# 5. **Code Changes**

## 5.1 Replace `json-worker.js` with the hardened worker

**File**: `src/redis/utils/json-worker.js`

**Anchor**: Locate this exact block:

```js
'use strict';

// src/redis/utils/json-worker.js
import { parentPort } from 'node:worker_threads';
import { Buffer } from 'node:buffer';

if (!parentPort) {
  throw new Error('json-worker must be run in a Worker thread');
}

function toUtf8String(payload) {
  if (payload == null) return '';

  if (typeof payload === 'string') return payload;

  // Buffer may arrive as Uint8Array via structured clone.
  if (Buffer.isBuffer(payload)) return payload.toString('utf8');

  if (payload instanceof ArrayBuffer) {
    return Buffer.from(payload).toString('utf8');
  }

  if (ArrayBuffer.isView(payload)) {
    return Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).toString('utf8');
  }

  return String(payload);
}

function postFailure(id, err, code = 'JSON_PARSE_ERROR') {
  parentPort.postMessage({
    id,
    ok: false,
    error: err?.message || String(err),
    code,
  });
}

parentPort.on('message', (msg) => {
  const { id, payload, options } = msg || {};

  try {
    const text = toUtf8String(payload);

    // No reviver support here because functions cannot safely cross worker boundaries.
    // Higher-level typed decoding belongs above JsonParsePool.
    const json = JSON.parse(text);

    parentPort.postMessage({
      id,
      ok: true,
      json,
    });
  } catch (err) {
    postFailure(id, err, 'JSON_PARSE_ERROR');
  } finally {
    // Intentionally do not retain references to payload/text/json.
    // The function frame is enough for GC cleanup.
    void options;
  }
});
```

**Change**: Replace it with:

**Payload**:

```js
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
```

---

## 5.2 Optional compatibility patch for older `JsonParsePool` snapshots

This is not required for compatibility, because the worker still returns `ok`, `json`, `error`, and `code`. But your current uploaded `json-pool.js` older snapshot ignores most of the richer worker error metadata. This patch preserves existing behavior and simply propagates better error fields from the worker. 

**File**: `src/redis/utils/json-pool.js`

**Anchor**: Locate this exact block:

```js
    worker.on('message', (msg) => {
      const { id, ok, json, error } = msg || {};
      const p = pending.get(id);
      if (!p) return;

      pending.delete(id);
      record.load--;

      if (ok) p.resolve(json);
      else p.reject(Object.assign(new Error(error || 'JSON parse failed'), { code: 'JSON_PARSE_ERROR' }));
    });
```

**Change**: Replace it with:

**Payload**:

```js
    worker.on('message', (msg) => {
      const {
        id,
        ok,
        json,
        error,
        code,
        name,
        offset,
        payloadBytes,
        bytes,
        durationMs,
      } = msg || {};

      const p = pending.get(id);
      if (!p) return;

      pending.delete(id);
      record.load--;

      if (ok === true || ok === 1) {
        p.resolve(json);
        return;
      }

      const err = Object.assign(
        new Error(error || 'JSON parse failed'),
        {
          code: code || 'JSON_PARSE_ERROR',
        },
      );

      if (name) err.name = name;
      if (offset !== undefined) err.offset = offset;
      if (payloadBytes !== undefined) err.payloadBytes = payloadBytes;
      if (bytes !== undefined && err.payloadBytes === undefined) err.payloadBytes = bytes;
      if (durationMs !== undefined) err.durationMs = durationMs;

      p.reject(err);
    });
```

---

## 5.3 No `pubsub.js` patch required

The worker still supports Redis parser `Buffer`, sliced/subarray `Buffer`, strings, binary-safe UTF-8 JSON payloads, malformed payloads, and non-JSON payloads that are skipped upstream by detection. The brief says `JsonParsePool` owns transfer policy and `PubSubManager` owns Redis message interpretation, so no pub/sub patch is needed here. 

---

# 6. **Worker Protocol Contract**

## request shape

```js
{
  id,
  payload,
  options
}
```

`id` must be a `string` or `number`.

## success response shape

Default compact success:

```js
{
  id,
  ok: true,
  json
}
```

With diagnostics enabled:

```js
{
  id,
  ok: true,
  json,
  bytes,
  durationMs,
  version
}
```

## failure response shape

```js
{
  id,
  ok: false,
  code,
  error,
  name,
  payloadBytes,
  bytes,
  offset,
  durationMs
}
```

`stack` appears only when `options.includeStack === true`.

## compatibility with `ok: true/false`

The new worker emits `ok: true` / `ok: false`.

## compatibility with older `ok: 1/0`

Older pool code checks truthiness, so `ok: true` is accepted. The optional pool patch explicitly accepts both `ok === true` and `ok === 1`.

## options behavior

Supported worker-side options:

```js
{
  strictTypes: false,
  allowEmpty: false,
  emptyAsNull: false,
  maxTextBytes: 32 * 1024 * 1024,
  maxDepth: 0,
  includeStack: false,
  metrics: false,
  diagnostics: false
}
```

## malformed message behavior

Malformed messages never throw out of the worker handler. They return:

```js
{
  id: null,
  ok: false,
  code: 'JSON_WORKER_BAD_MESSAGE',
  error: 'JSON worker message must be an object',
  name: 'JsonWorkerError'
}
```

Missing or invalid `id` returns:

```js
{
  id: null,
  ok: false,
  code: 'JSON_WORKER_MISSING_ID',
  error: 'JSON worker message is missing a valid id'
}
```

---

# 7. **Payload Handling Contract**

## string behavior

Strings parse directly. This is the fastest path and avoids `Buffer.from()`.

## Buffer behavior

Buffers decode with:

```js
payload.toString('utf8')
```

This is appropriate because Redis pub/sub payloads are expected to be UTF-8 JSON when using `subscribeJSON()`.

## Uint8Array behavior

Structured-cloned Buffers may arrive as `Uint8Array`. The worker uses:

```js
Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength)
```

so slices are respected.

## ArrayBuffer behavior

ArrayBuffers are read safely with:

```js
Buffer.from(payload)
```

The worker does not transfer or detach anything. Transfer policy belongs to `JsonParsePool`.

## DataView / typed array behavior

All views use `byteOffset` and `byteLength`.

## null / undefined behavior

By default, `null` and `undefined` become empty text and return `JSON_TEXT_EMPTY`. With `emptyAsNull: true`, they resolve as parsed `null`.

## empty payload behavior

Default:

```js
JSON_TEXT_EMPTY
```

With `allowEmpty: true`, the worker lets `JSON.parse('')` produce a normal `JSON_PARSE_ERROR`.

With `emptyAsNull: true`, empty becomes `null`.

## strict mode behavior

With `strictTypes: true`, unsupported payload types return:

```js
JSON_PAYLOAD_UNSUPPORTED
```

## unsupported payload behavior

With `strictTypes: false`, unsupported values preserve compatibility by falling back to:

```js
String(payload)
```

That means odd objects usually become parse failures, not worker crashes.

---

# 8. **Error Contract**

## error codes

The worker can emit:

```txt
JSON_WORKER_BAD_MESSAGE
JSON_WORKER_MISSING_ID
JSON_PAYLOAD_UNSUPPORTED
JSON_PAYLOAD_TOO_LARGE
JSON_TEXT_EMPTY
JSON_PARSE_ERROR
JSON_MAX_DEPTH_EXCEEDED
JSON_WORKER_INTERNAL_ERROR
```

## parse errors

Malformed JSON returns `JSON_PARSE_ERROR`, with a safe `error` message and, when available, an `offset`.

## unsupported payload errors

Strict mode returns `JSON_PAYLOAD_UNSUPPORTED`.

## bad message errors

Malformed worker protocol messages return `JSON_WORKER_BAD_MESSAGE`.

## payload limit errors

Payloads above `maxTextBytes` return `JSON_PAYLOAD_TOO_LARGE`.

## stack trace policy

No stack trace by default. Stack is included only when:

```js
options.includeStack === true
```

## safe error serialization

The worker never includes payload contents in errors. Error messages are truncated to 512 characters.

---

# 9. **RawNode Redis Integration**

## `JsonParsePool` compatibility

The worker remains compatible with pool calls like:

```js
record.worker.postMessage({
  id,
  payload: job.payload,
  options: job.workerOptions,
}, job.transferList);
```

The brief explicitly requires that compatibility. 

## `subscribeJSON()` compatibility

No change required. `subscribeJSON()` still receives parsed `json` on success and a failure on malformed payloads.

## `psubscribeJSON()` compatibility

No change required. Pattern-based JSON messages use the same worker parse path.

## pub/sub ordering compatibility

Ordering remains a pool/pubsub responsibility. The worker replies per job and does not schedule or reorder work internally.

## Redis parser Buffer safety

The worker does not transfer Redis parser-backed Buffers. It only reads whatever payload the pool sends. Transfer-list boundaries remain owned by `JsonParsePool`.

## structured clone behavior

Structured clone may convert Buffers into typed-array-like values. The worker handles both `Buffer` and typed array views safely.

## transfer-list boundaries

No transfer policy is implemented inside the worker. This is deliberate because the pool owns transfer policy and must avoid detaching socket-backed Redis parser buffers. 

---

# 10. **Testing Strategy**

Test these:

```js
// valid JSON string
await pool.parse('{"ok":true}', 'events');

// valid Buffer
await pool.parse(Buffer.from('{"ok":true}'), 'events');

// Uint8Array
await pool.parse(new Uint8Array(Buffer.from('{"ok":true}')), 'events');

// ArrayBuffer
await pool.parse(Buffer.from('{"ok":true}').buffer, 'events');

// DataView
const b = Buffer.from('{"ok":true}');
await pool.parse(new DataView(b.buffer, b.byteOffset, b.byteLength), 'events');

// null / undefined default
await assert.rejects(() => pool.parse(null, 'events'));
await assert.rejects(() => pool.parse(undefined, 'events'));

// emptyAsNull
worker.postMessage({
  id: 1,
  payload: '',
  options: { emptyAsNull: true }
});

// malformed JSON
await assert.rejects(() => pool.parse('{bad}', 'events'));

// malformed message
worker.postMessage(null);

// missing id
worker.postMessage({ payload: '{"ok":true}' });

// strict type
worker.postMessage({
  id: 1,
  payload: { a: 1 },
  options: { strictTypes: true }
});

// payload too large
worker.postMessage({
  id: 1,
  payload: '{"ok":true}',
  options: { maxTextBytes: 2 }
});

// ping
worker.postMessage({ id: 'health', type: 'ping' });
```

Also test pub/sub JSON paths:

```js
redis.subscribeJSON('events', handler);
redis.psubscribeJSON('events:*', handler);
```

---

# 11. **Benchmarking Plan**

Benchmark:

* small JSON strings
* medium JSON strings
* large JSON strings
* Buffer payloads
* Uint8Array payloads
* DataView payloads
* `metrics:false` vs `metrics:true`
* malformed JSON cost
* strict type rejection cost
* `maxDepth:0` vs enabled depth checks
* worker parse latency
* parent/worker roundtrip overhead
* comparison against current worker
* comparison against main-thread `JSON.parse()`

Be honest in results: for tiny JSON, worker roundtrip overhead may be slower than main-thread parse. The worker path is most valuable for large payloads and high-throughput pub/sub where event-loop protection matters.

---

# 12. **Final Production Checklist**

Before calling this worker enterprise-ready:

* current request shape is preserved
* current success shape is preserved
* current failure shape is preserved
* old pool truthy `ok` behavior remains compatible
* worker never throws out of `parentPort.on('message')`
* malformed JSON never crashes the worker
* malformed worker messages are handled
* missing `id` is handled
* unsupported payloads are handled
* strict mode works
* empty payload behavior is explicit
* `maxTextBytes` is enforced
* optional `maxDepth` works
* errors do not leak payload contents
* stack traces are disabled by default
* diagnostics are optional
* ping/pong works
* no queueing is added to the worker
* no timeout logic is added to the worker
* no transfer policy is added to the worker
* Redis parser-backed Buffers are not detached
* `JsonParsePool` remains responsible for scheduling, timeout, cancellation, respawn, overflow, and backpressure
* `subscribeJSON()` and `psubscribeJSON()` remain compatible
