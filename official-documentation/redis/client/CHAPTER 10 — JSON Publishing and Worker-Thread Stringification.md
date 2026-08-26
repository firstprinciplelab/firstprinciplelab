# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 10 — JSON Publishing and Worker-Thread Stringification**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/utils/json-stringify-pool.js`, `src/redis/utils/json-stringify-worker.js`, `src/redis/utils/encoders.js`, `src/redis/core/encoders.js`, `src/redis/core/connection.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` exposes two JSON-oriented publishing methods:

* `publishJSONRaw()` publishes caller-supplied bytes or text without serializing or validating them.
* `publishJSON()` serializes a JavaScript value and then delegates to the client’s normal publishing path.

`publishJSON()` can run `JSON.stringify()` directly on the main JavaScript thread or, when enabled and selected, send the value to a lazily created `JsonStringifyPool` backed by Node.js worker threads. Worker output is returned as a UTF-8 `Buffer` and then published through the same acknowledged or dedicated publisher path documented in Chapter 8.

Worker offload affects only JSON serialization. It does not create a separate Redis publishing protocol, change Redis Pub/Sub semantics, or make the subsequent Redis publish cancellable through the serialization job’s `AbortSignal`.

---

# **2. What Problem Does JSON Publishing Solve?**

## **2.1 Challenge 1 — Redis publishes bytes, not JavaScript objects**

Redis `PUBLISH` accepts a channel and a payload. It does not serialize JavaScript objects.

Without a JSON helper, application code must perform two operations explicitly:

```js
const payload = JSON.stringify(value);
await redis.publish(channel, payload);
```

`publishJSON()` combines these steps while preserving the existing `publish()` return contract.

## **2.2 Challenge 2 — Large `JSON.stringify()` operations run synchronously**

Native `JSON.stringify()` is synchronous. A sufficiently large array or object can delay the Node.js event loop while serialization completes.

The optional worker path moves the serialization operation itself to `node:worker_threads`.

It does not move every part of the operation off the main thread. The main thread still performs:

* Offload-policy evaluation.
* Worker-pool creation.
* `Worker.postMessage()` and structured cloning.
* Worker-result handling.
* Redis command encoding.
* Socket admission.
* Promise settlement.

## **2.3 Challenge 3 — Not every value benefits from worker offload**

Starting a worker job for a small number, short string, or small object can add coordination overhead without reducing meaningful event-loop work.

The client therefore supports:

* A global `auto` mode.
* Structural thresholds.
* A global `always` or `never` mode.
* Per-call force or disable controls.

## **2.4 Challenge 4 — Worker saturation requires an explicit policy**

The pool can reach:

* Its total in-flight limit.
* A per-worker in-flight limit.
* A state with no usable workers.
* An optional queue limit.

The pool supports `sync`, `reject`, `drop`, and `queue` pressure policies. The high-level client then applies its own compatibility fallback rule around pool rejections.

## **2.5 Challenge 5 — Worker failures and lifecycle must be owned**

A worker can:

* Reject a serialization value.
* Exit.
* Emit an error.
* Exceed a respawn budget.
* Be terminated during client shutdown.

`RawNodeRedis` owns the lazy pool and closes or destroys it with the client.

## **2.6 Challenge 6 — Serialization completion is not Redis acknowledgement**

Worker success means that a JSON payload was produced. It does not mean that Redis accepted or delivered the publication.

After serialization, `publishJSON()` still calls:

```js
this.publish(channel, payload)
```

The final return value and acknowledgement level depend on whether `publish()` uses:

* The main command connection.
* The optional dedicated publisher connection.

## **2.7 Source-backed solution**

| Concern                                    | Current mechanism                                 |
| ------------------------------------------ | ------------------------------------------------- |
| Publish caller-supplied JSON text directly | `publishJSONRaw()`                                |
| Serialize and publish a JavaScript value   | `publishJSON()`                                   |
| Avoid eager worker allocation              | `_jsonStringifyPool` begins as `null`             |
| Select worker use without pre-stringifying | Type- and size-based heuristics                   |
| Move selected serialization off-thread     | `JsonStringifyPool.stringifyToBuffer()`           |
| Bound concurrent worker jobs               | `maxInFlight` and `maxWorkerInFlight`             |
| Optionally queue pressure                  | `maxQueued` and `maxQueuedBytes`                  |
| Choose pressure behavior                   | `overflow`                                        |
| Abort or time-bound serialization jobs     | Per-call `signal` and `timeoutMs`                 |
| Recover worker capacity                    | Configurable worker respawn                       |
| Publish the generated payload              | Existing `publish()` path                         |
| Clean up workers                           | Client `close()`, `disconnect()`, and `destroy()` |

---

# **3. Public API and Stability**

| Member                                   | Classification                                  | Purpose                                                                 | Returns                        | Stability                                                 |
| ---------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------- |
| `publishJSONRaw(channel, json)`          | Public instance API                             | Publish caller-supplied text or bytes without JSON serialization        | Publish Promise                | Public                                                    |
| `publishJSON(channel, value, opts = {})` | Public instance API                             | Serialize a JavaScript value and publish the resulting UTF-8 payload    | Publish Promise                | Public                                                    |
| `json.stringify` constructor options     | Public configuration consumed by `RawNodeRedis` | Configure offload heuristics, pool scheduling, and worker serialization | Normalized/stored client state | Public configuration                                      |
| `json:stringify:offload`                 | Client event                                    | Report a selected worker-offload attempt                                | Event payload                  | Publicly observable                                       |
| `_jsonStringifyPool`                     | 🔒 Internal field                               | Lazily created `JsonStringifyPool`                                      | Internal pool or `null`        | Internal / unstable                                       |
| `_getJsonStringifyPool()`                | 🔒 Internal method                              | Create or return the client-owned pool                                  | `JsonStringifyPool`            | Internal / unstable                                       |
| `_shouldOffloadJsonStringify()`          | 🔒 Internal method                              | Apply mode and structural heuristics                                    | Boolean                        | Internal / unstable                                       |
| `JsonStringifyPool`                      | Supporting-module export                        | Worker scheduling and lifecycle                                         | Pool instance                  | Not package-public through the current package entrypoint |
| `JsonStringifyPoolError`                 | Supporting-module export                        | Worker-pool failure details                                             | Error                          | Not package-public through the current package entrypoint |

The high-level JSON publishing API is package-public through `RawNodeRedis`. The pool is an implementation dependency and is not re-exported from the active package root.

---

# **4. Mental Model**

```txt
publishJSON(channel, value, opts)
            │
            ├─► Is worker offload globally enabled?
            │        no ─► JSON.stringify on main thread
            │
            ├─► Is offload disabled for this call?
            │        yes ─► JSON.stringify on main thread
            │
            ├─► Is offload forced?
            │        yes ─► worker path
            │
            └─► Evaluate mode and heuristics
                     │
               ┌─────┴─────┐
               │           │
               ▼           ▼
          sync path     worker path
               │           │
               │     lazy JsonStringifyPool
               │           │
               │     Worker.postMessage(value)
               │           │
               │     JSON.stringify in worker
               │           │
               │     transferred UTF-8 Buffer
               │           │
               └─────┬─────┘
                     ▼
             publish(channel, payload)
                     │
          ┌──────────┴───────────┐
          │                      │
          ▼                      ▼
   main connection        dedicated publisher
   command ticket         no command ticket
   Redis reply            synthetic -1
          │                      │
          └──────────┬───────────┘
                     ▼
          publishJSON Promise settles
```

The worker pool is not part of Redis reply correlation. It produces the payload before the Redis publish is dispatched.

---

# **5. `publishJSONRaw()`**

## **5.1 Signature**

```js
publishJSONRaw(
  channel,
  json,
): Promise<unknown>
```

The implementation is:

```js
return this.publish(channel, json);
```

## **5.2 Parameters**

| Parameter | Runtime behavior                                              | Required | Meaning                 |
| --------- | ------------------------------------------------------------- | -------: | ----------------------- |
| `channel` | Any channel value accepted by the specialized publish encoder |      Yes | Redis Pub/Sub channel   |
| `json`    | Any payload value accepted by `publish()`                     |      Yes | Caller-supplied payload |

## **5.3 What the method does**

`publishJSONRaw()` performs no:

* `JSON.stringify()`.
* JSON syntax validation.
* UTF-8 validation.
* Worker-pool access.
* Offload-policy evaluation.
* JSON-specific error wrapping.
* JSON stringify metric update.

It inherits all publishing behavior from `publish()`.

## **5.4 Intended input**

The source comment describes:

* An existing JSON string.
* A UTF-8 Buffer containing JSON.

Those are the intended forms.

Executable code does not enforce them.

> **Code/Comment Mismatch**
>
> The method comment describes an existing JSON string or UTF-8 Buffer, but executable code forwards any value to `publish()`. A plain object is not JSON-serialized by this method.

For example:

```js
await redis.publishJSONRaw(
  'events',
  { type: 'changed' },
);
```

does not serialize the object as JSON. The publish encoder’s compatibility conversion ordinarily applies:

```js
String(value)
```

which produces:

```txt
[object Object]
```

for a plain object.

## **5.5 Return behavior**

| Publish route                                 | Promise result               |
| --------------------------------------------- | ---------------------------- |
| Main command connection                       | Parsed Redis `PUBLISH` reply |
| Dedicated publisher selected by configuration | Synthetic `-1`               |
| Encoding or command failure                   | Rejected Promise             |

## **5.6 Redis request/reply separation**

| Layer                  | Behavior                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | `PUBLISH <channel> <caller-supplied-payload>`                                                     |
| Redis normally replies | ⚠️ **External Redis behavior:** ordinarily an integer recipient count unless replies are disabled |
| RawNode Redis exposes  | Parsed main-connection reply, or synthetic `-1` through the dedicated publisher route             |

## **5.7 Pre-serialized JSON example**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const payload = JSON.stringify({
    type: 'account.updated',
    accountId: 42,
  });

  const subscriberCount = await redis.publishJSONRaw(
    'events:accounts',
    payload,
  );

  console.log({ subscriberCount });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* JSON serialization occurs in the application before the method call.
* No JSON worker is created.
* The payload is published through the normal `publish()` route.
* The return value is controlled by the configured publisher path.

---

# **6. `publishJSON()`**

## **6.1 Signature**

```js
async publishJSON(
  channel,
  value,
  opts = {},
): Promise<unknown>
```

## **6.2 Parameters**

| Parameter | Accepted form                       | Required | Meaning                                         |
| --------- | ----------------------------------- | -------: | ----------------------------------------------- |
| `channel` | Any channel accepted by `publish()` |      Yes | Redis Pub/Sub channel and worker-pool shard key |
| `value`   | JavaScript value                    |      Yes | Value to serialize                              |
| `opts`    | Object                              |       No | Per-call serialization controls                 |

## **6.3 Per-call options**

| Option           | Type                            |                       Default | Meaning                                                                  |
| ---------------- | ------------------------------- | ----------------------------: | ------------------------------------------------------------------------ |
| `disableOffload` | Truthy/falsy value              |                       `false` | Bypass worker selection and stringify on the main thread                 |
| `thresholdBytes` | Number-compatible value         | Client’s configured threshold | Per-call threshold used for string and binary auto-heuristics            |
| `offload`        | Boolean                         |                   `undefined` | `true` forces a worker attempt; `false` forces main-thread serialization |
| `timeoutMs`      | Number                          |    Pool default, normally `0` | Worker-job timeout; does not time-bound the Redis publish                |
| `signal`         | `AbortSignal`-compatible object |                   `undefined` | Aborts the worker job; does not abort the subsequent Redis publish       |
| `workerOptions`  | Object                          |     Configured worker options | Shallow per-call override of worker serialization policy                 |

## **6.4 Return value**

`publishJSON()` does not return the serialized string or Buffer.

It returns the result of:

```js
this.publish(channel, serializedPayload)
```

| Publish route                                | Resolved value                             |
| -------------------------------------------- | ------------------------------------------ |
| Main connection                              | Parsed Redis reply, ordinarily a number    |
| Dedicated publisher                          | Synthetic `-1`                             |
| Serialization failure under strict rejection | Promise rejection                          |
| Redis publish failure                        | Promise rejection from the publishing path |

## **6.5 Promise behavior**

Because `publishJSON()` is declared `async`:

* A synchronous `JSON.stringify()` error becomes a rejected Promise.
* A worker-pool error becomes a rejected Promise only when it is not converted into a synchronous fallback.
* A publish-stage error becomes a rejected Promise after serialization succeeds.

## **6.6 Input mutation**

The client does not intentionally modify `value`.

For queued worker jobs, the pool retains the original value reference until that job is dispatched to a worker. Treat the value and its nested mutable data as immutable until the returned Promise settles.

---

# **7. Serialization Path Precedence**

The current decision order is:

```txt
1. Is json.stringify.enabled truthy?
2. Is disableOffload truthy?
3. Is offload exactly false?
4. Is offload exactly true?
5. Is mode "always" or "never"?
6. Apply automatic heuristics.
```

## **7.1 Precedence matrix**

| Global configuration                      | Per-call option        | Effective serialization path |
| ----------------------------------------- | ---------------------- | ---------------------------- |
| Worker support disabled                   | `offload: true`        | Main thread                  |
| Worker support enabled                    | `disableOffload: true` | Main thread                  |
| Worker support enabled                    | `offload: false`       | Main thread                  |
| Worker support enabled, mode `never`      | `offload: true`        | Worker attempt               |
| Worker support enabled, mode `always`     | `offload: false`       | Main thread                  |
| Worker support enabled, mode `auto`       | No override            | Heuristic selection          |
| Worker support enabled, unrecognized mode | No override            | Heuristic selection          |

> **Global enablement requirement**
>
> `offload: true` does not enable the worker subsystem by itself. `json.stringify.enabled` must already be enabled.

## **7.2 `disableOffload` has highest per-call precedence**

This remains synchronous:

```js
await redis.publishJSON(
  'events',
  value,
  {
    disableOffload: true,
    offload: true,
  },
);
```

## **7.3 Mode validation**

The client does not validate `mode` against an explicit set.

Only these exact strings receive special handling:

```txt
always
never
```

Any other value follows automatic heuristics.

Use the documented values:

```txt
auto
always
never
```

---

# **8. Main-Thread Serialization Path**

The synchronous serializer is:

```js
const out = JSON.stringify(value);
return out === undefined ? 'undefined' : out;
```

## **8.1 Behavior**

* Serialization executes on the calling Node.js thread.
* The resulting JavaScript string is passed to `publish()`.
* No worker pool is created.
* The client increments `jsonStringifySyncFallbacks`.
* Any `JSON.stringify()` exception rejects the async method.
* Worker-specific serialization options are ignored.

## **8.2 Historical top-level `undefined` behavior**

Native `JSON.stringify(undefined)` returns JavaScript `undefined`.

The client converts that result into the literal string:

```txt
undefined
```

The same substitution applies to other top-level values for which native `JSON.stringify()` returns undefined, including ordinary top-level functions and symbols.

> **JSON validity boundary**
>
> The literal text `undefined` is not valid JSON. The method name does not guarantee that every accepted JavaScript value produces valid JSON text.

## **8.3 Already serialized strings**

Calling:

```js
await redis.publishJSON(
  'events',
  '{"type":"changed"}',
);
```

serializes the string as a JSON string value. The published payload contains quotes and escaped inner quotes.

Use `publishJSONRaw()` when the input is already serialized JSON.

## **8.4 Buffers**

Calling `publishJSON()` with a Buffer serializes the Buffer according to `JSON.stringify()` semantics. It does not publish the Buffer’s raw bytes.

Use:

```js
publishJSONRaw(channel, buffer)
```

or:

```js
publishBuffer(channel, buffer)
```

when raw Buffer payload bytes are required.

## **8.5 Errors**

Native failures such as circular structures or default BigInt serialization are not wrapped by `publishJSON()` on the synchronous path.

They are ordinary rejected-Promise errors from `JSON.stringify()`.

The exact native message is runtime-controlled and can vary.

---

# **9. Automatic Offload Heuristics**

When mode is neither `always` nor `never`, `_shouldOffloadJsonStringify()` uses inexpensive structural tests without first serializing the value.

## **9.1 Heuristic table**

| Value kind                           | Automatic offload decision                                                |
| ------------------------------------ | ------------------------------------------------------------------------- |
| `null` or `undefined`                | Main thread                                                               |
| String                               | Offload when UTF-8 byte length is at least `thresholdBytes`               |
| Number                               | Main thread                                                               |
| Boolean                              | Main thread                                                               |
| Buffer                               | Offload when `byteLength` is at least `thresholdBytes`                    |
| ArrayBuffer                          | Offload when `byteLength` is at least `thresholdBytes`                    |
| Typed-array/DataView object          | Offload when `byteLength` is at least `thresholdBytes`                    |
| Array                                | Offload when `length` is at least `arrayThreshold`                        |
| Other object                         | Offload when enumerable own string-key count reaches `objectKeyThreshold` |
| Function, symbol, or other primitive | Main thread                                                               |

## **9.2 Default heuristic thresholds**

| Threshold                | Client default |
| ------------------------ | -------------: |
| String/binary threshold  |  `65536` bytes |
| Array-length threshold   |         `4096` |
| Object-own-key threshold |         `1024` |

## **9.3 Heuristics do not estimate final JSON output size**

The client does not stringify the value to decide whether it is large.

Consequences include:

* A deeply nested object with one top-level key can stay on the main thread.
* A shallow object with many small keys can be offloaded.
* A sparse array’s `length` can select offload even when it has few populated positions.
* A Map, Set, Date, or class instance normally has few enumerable own keys and can stay synchronous in `auto` mode.
* Binary raw byte length can differ substantially from final JSON text size.

## **9.4 Per-call threshold scope**

`opts.thresholdBytes` affects:

* Strings.
* Buffers.
* ArrayBuffers.
* Typed-array views.

It does not replace:

* `arrayThreshold`.
* `objectKeyThreshold`.

There are no per-call array- or object-threshold options.

## **9.5 Object-classification mismatch**

The source comment labels the own-key heuristic as applying to “Plain objects.”

Executable code applies it to any remaining value whose type is:

```js
'object'
```

after arrays and binary values have been handled.

> **Code/Comment Mismatch**
>
> The executable heuristic is broader than the comment: it counts enumerable own string keys on any remaining object, not only plain objects.

---

# **10. Constructor Configuration — Client Policy**

JSON configuration is not given a profile baseline in `normalizeRedisOptions()`. It is retained through the normal deep merge and interpreted directly by `RawNodeRedis`.

## **10.1 Offload-policy options**

| Option                              | Accepted behavior                                     | Computed default | Meaning                                | Resource impact                         |
| ----------------------------------- | ----------------------------------------------------- | ---------------: | -------------------------------------- | --------------------------------------- |
| `json.stringify.enabled`            | Evaluated by truthiness                               |          `false` | Enables eligibility for worker offload | Does not create workers by itself       |
| `json.stringify.mode`               | `auto`, `always`, `never`; other values act like auto |           `auto` | Controls global selection behavior     | `always` increases worker-job frequency |
| `json.stringify.thresholdBytes`     | Numeric-compatible                                    |          `65536` | String and binary auto threshold       | No allocation by itself                 |
| `json.stringify.arrayThreshold`     | Numeric-compatible                                    |           `4096` | Array-length auto threshold            | No allocation by itself                 |
| `json.stringify.objectKeyThreshold` | Numeric-compatible                                    |           `1024` | Own enumerable key-count threshold     | No allocation by itself                 |

## **10.2 Threshold normalization nuances**

The constructor uses `||` when applying defaults.

For example:

```js
(js && js.thresholdBytes) || (64 * 1024)
```

Consequences:

* Numeric `0` selects the default rather than zero.
* A negative truthy value reaches `Math.max()` and is clamped to zero.
* `arrayThreshold` is clamped to at least `64`.
* `objectKeyThreshold` is clamped to at least `16`.

Per-call `thresholdBytes: 0` is retained because it is supplied through destructuring rather than the constructor’s `||` expression.

## **10.3 Boolean guidance**

`enabled` is converted with:

```js
!!js.enabled
```

Use actual Boolean values. A non-empty string such as `"false"` is truthy and therefore enables the feature.

---

# **11. Constructor Configuration — Worker Pool**

When the pool is first created, these options are forwarded from `json.stringify`.

| Option                 |                     Pool-normalized default | Meaning                                               |
| ---------------------- | ------------------------------------------: | ----------------------------------------------------- |
| `workers`              |             `min(4, max(1, CPU count - 1))` | Number of worker threads                              |
| `maxInFlight`          | `4096`, with a client-side minimum of `128` | Maximum active jobs across the pool                   |
| `maxWorkerInFlight`    |  `ceil(maxInFlight / workers)`, minimum `1` | Maximum active jobs assigned to one worker            |
| `maxQueued`            |                                         `0` | Maximum waiting jobs; zero disables queueing          |
| `maxQueuedBytes`       |                                  `67108864` | Estimated queued-byte limit                           |
| `overflow`             |                                      `sync` | Pressure behavior                                     |
| `strategy`             |                                      `auto` | Worker-selection strategy                             |
| `timeoutMs`            |                                         `0` | Default job timeout; zero disables                    |
| `closeTimeoutMs`       |                                      `5000` | Pool’s own default close timeout                      |
| `respawn`              |                                      `true` | Respawn failed workers                                |
| `maxRespawnsPerWorker` |                                        `10` | Respawn limit within the configured window            |
| `respawnWindowMs`      |                                     `60000` | Respawn accounting window                             |
| `respawnBackoffMs`     |                                       `250` | Initial linear respawn-delay unit                     |
| `respawnBackoffMaxMs`  |                                      `5000` | Respawn-delay cap                                     |
| `workerOptions`        |                                        `{}` | Worker serialization policy                           |
| `serialization`        |                                           — | Legacy alias used only when `workerOptions` is absent |

## **11.1 Valid overflow values**

The pool recognizes:

```txt
sync
reject
drop
queue
```

An invalid pool value is normalized to:

```txt
sync
```

## **11.2 Valid worker-selection strategies**

```txt
auto
least-loaded
round-robin
shard
adaptive
```

An invalid strategy becomes:

```txt
auto
```

## **11.3 Queue defaults**

Queueing is disabled by default:

```txt
maxQueued = 0
```

Setting:

```js
overflow: 'queue'
```

without also setting a positive `maxQueued` cannot retain waiting jobs.

## **11.4 Queue-byte estimation limitation**

The pool estimates queued bytes only for:

* Strings.
* Buffers.
* ArrayBuffers.
* Typed-array views.

Objects, arrays, Maps, Sets, and most other values receive an estimated byte size of zero.

> **Memory-limit boundary**
>
> `maxQueuedBytes` does not accurately bound the retained size of queued object and array graphs. `maxQueued` remains the applicable job-count bound for those values.

## **11.5 Unref settings are not forwarded by `RawNodeRedis`**

`JsonStringifyPool` supports internal options named:

```txt
unrefWorkers
unrefTimers
```

The current `RawNodeRedis` constructor does not include them in `_jsonStringifyPoolOptions`.

Consequently, client-owned JSON workers and pool timers use the pool defaults:

```txt
unrefWorkers = false
unrefTimers = false
```

They can keep the Node.js process active until cleanup.

---

# **12. Worker Serialization Options**

Configured worker options can be supplied through:

```js
json: {
  stringify: {
    workerOptions: {
      // ...
    },
  },
}
```

The compatibility alias:

```js
serialization
```

is used only when `workerOptions` is absent or not an object.

Per-call `opts.workerOptions` is shallowly merged over the configured worker options.

## **12.1 Worker option matrix**

| Worker option    |     Default | Supported values or meaning                                                    |
| ---------------- | ----------: | ------------------------------------------------------------------------------ |
| `strictTypes`    |     `false` | Reject selected unsupported or custom object forms in advanced normalization   |
| `undefinedAs`    | `undefined` | `undefined`, `null`, `omit`, `throw`                                           |
| `functions`      |      `omit` | `omit`, `null`, `throw`                                                        |
| `symbols`        |      `omit` | `omit`, `null`, `throw`                                                        |
| `bigint`         |     `throw` | `throw`, `string`, `number`                                                    |
| `circular`       |     `throw` | `throw`, `string`, `[Circular]`, `null`                                        |
| `buffers`        |   `default` | `default`, `base64`, `array`                                                   |
| `typedArrays`    |   `default` | `default`, `base64`, `array`                                                   |
| `arrayBuffers`   |   `default` | `default`, `base64`, `array`                                                   |
| `maps`           |   `default` | `default`, `object`, `entries`                                                 |
| `sets`           |   `default` | `default`, `array`                                                             |
| `errors`         |   `default` | `default`, `object`, `message`                                                 |
| `maxDepth`       |         `0` | Maximum advanced-normalization depth; zero disables                            |
| `maxOutputBytes` |  `67108864` | Maximum UTF-8 output bytes; zero disables                                      |
| `includeStack`   |     `false` | Include truncated worker error stacks and Error-object stacks where applicable |
| `diagnostics`    |     `false` | Include worker protocol and timing metadata                                    |
| `metrics`        |     `false` | Alias that also enables worker diagnostics                                     |

## **12.2 Default fast path**

When serialization-policy options remain at their defaults, the worker uses native:

```js
JSON.stringify(value)
```

and replaces a top-level undefined result with the literal string:

```txt
undefined
```

This preserves the client’s historical top-level behavior.

## **12.3 Advanced policy examples**

### **Serialize BigInt values as strings**

```js
const redis = new RawNodeRedis({
  json: {
    stringify: {
      enabled: true,
      mode: 'always',
      overflow: 'reject',
      workerOptions: {
        bigint: 'string',
      },
    },
  },
});
```

A BigInt nested in a cloneable value is converted to decimal text before final JSON serialization.

### **Replace circular references**

```js
workerOptions: {
  circular: 'null',
}
```

or:

```js
workerOptions: {
  circular: '[Circular]',
}
```

The `string` and `[Circular]` policies both result in the literal replacement text:

```txt
[Circular]
```

in the current worker implementation.

## **12.4 BigInt-as-number warning**

```js
bigint: 'number'
```

uses:

```js
Number(value)
```

without a safe-integer check. Large values can lose precision.

## **12.5 No replacer or spacing API**

`publishJSON()` does not expose native `JSON.stringify()` parameters for:

* A replacer function.
* A replacer array.
* Pretty-print indentation.

Worker options provide source-defined policies instead.

## **12.6 Worker transport boundary**

The pool sends the value through:

```js
Worker.postMessage()
```

before the worker can apply its serialization policy.

A value must therefore be accepted by the worker-thread structured-clone transport. A post-message failure can occur before worker rules for functions, symbols, or custom object handling execute.

---

# **13. Lazy Pool Creation and Worker Ownership**

The constructor stores:

```js
this._jsonStringifyPool = null;
```

Workers are not spawned merely because JSON offload is enabled.

## **13.1 Creation trigger**

The pool is created only after all of these conditions hold:

1. Worker offload is globally enabled.
2. The call is not forced to the main thread.
3. The call is selected for offload.
4. `publishJSON()` invokes `_getJsonStringifyPool()`.

The constructor of `JsonStringifyPool` immediately spawns the configured number of workers.

## **13.2 Pool ownership**

Each `RawNodeRedis` instance owns its own lazy pool.

Pools are not shared between:

* Independent clients.
* Duplicate clients.
* Role-pool clients.
* Cluster or Sentinel node clients.

A client that never selects offload creates no JSON stringify worker.

## **13.3 Pool and worker states**

Pool states:

```txt
ready
degraded
closing
closed
destroyed
```

Per-worker states:

```txt
alive
respawning
dead
```

## **13.4 Lifecycle diagram**

```txt
client construction
      │
      ▼
_jsonStringifyPool = null
      │
      │ first selected offload
      ▼
new JsonStringifyPool
      │
      ├─► spawn N workers
      │
      ▼
ready
  │
  ├─ worker failure ─► degraded
  │                       │
  │                       └─ respawn ─► ready
  │
  ├─ client.close() ─► closing
  │                       │
  │                       ├─ drain queued/in-flight jobs
  │                       ├─ initiate worker termination
  │                       └─ closed
  │
  └─ disconnect/destroy ─► destroyed
                              │
                              ├─ reject queued jobs
                              ├─ reject in-flight jobs
                              └─ initiate worker termination
```

## **13.5 Worker count**

When `workers` is absent, the pool computes:

```txt
min(4, max(1, available CPU count - 1))
```

It uses `os.availableParallelism()` when available and otherwise falls back to `os.cpus().length`.

---

# **14. Worker Selection and Channel Affinity**

`publishJSON()` passes the channel as the pool’s `shardKey`:

```js
stringifyToBuffer(value, channel, options)
```

## **14.1 Default `auto` strategy**

The pool:

1. Hashes the shard key with FNV-1a.
2. Prefers the corresponding worker when it is alive and has capacity.
3. Falls back to another usable least-loaded worker when required.

## **14.2 Strategy behavior**

| Strategy       | Behavior                                                                    |
| -------------- | --------------------------------------------------------------------------- |
| `auto`         | Prefer channel-based affinity, then fall back to least-loaded usable worker |
| `least-loaded` | Select the usable worker with the lowest load                               |
| `round-robin`  | Cycle through usable workers                                                |
| `shard`        | Require the worker selected by the shard hash when a shard key exists       |
| `adaptive`     | Prefer strict shard selection, then use least-loaded fallback               |

The channel-based routing is local worker scheduling. It is unrelated to Redis Cluster hash slots or Pub/Sub routing.

---

# **15. Worker Output Path**

The client requests:

```js
stringifyToBuffer()
```

rather than text output.

## **15.1 Worker-side output**

After serializing to text, the worker:

1. Calculates UTF-8 byte length.
2. Validates `maxOutputBytes`.
3. Allocates a dedicated Buffer with `Buffer.allocUnsafeSlow()`.
4. Writes the UTF-8 text into that Buffer.
5. Transfers its backing ArrayBuffer to the parent thread.

## **15.2 Parent-side output**

The pool wraps the transferred ArrayBuffer as:

```js
Buffer.from(arrayBuffer, offset, length)
```

The returned Buffer is then supplied to `publish()`.

The specialized `PUBLISH` encoder retains that Buffer as the payload part instead of concatenating the complete command into one Buffer.

> **Copying boundary**
>
> The worker path is not an end-to-end zero-copy operation. `JSON.stringify()` first creates text, and the worker writes that text into a dedicated transferable Buffer.

## **15.3 Input is not transferred**

The pool posts:

```js
{
  id,
  value,
  toBuffer,
  options,
}
```

without an input transfer list.

It does not intentionally detach caller-owned Buffer or ArrayBuffer input.

---

# **16. Overflow and Fallback Semantics**

There are two fallback layers:

1. The pool’s own overflow behavior.
2. The high-level client’s catch-and-fallback behavior.

Understanding both is essential.

## **16.1 Pool overflow behavior**

| Pool policy | Pressure behavior                                                   |
| ----------- | ------------------------------------------------------------------- |
| `sync`      | Perform native `JSON.stringify()` on the main thread and resolve    |
| `reject`    | Reject with `JSON_STRINGIFY_POOL_OVERFLOW`                          |
| `drop`      | Reject with `JSON_STRINGIFY_POOL_OVERFLOW` indicating a dropped job |
| `queue`     | Retain the job when queue limits allow; otherwise reject            |

## **16.2 Client catch behavior**

After selecting offload, `publishJSON()` catches every error from `stringifyToBuffer()`.

It then applies:

```js
if (this._jsonStringifyOverflow === 'reject') {
  throw error;
}

return this.publish(channel, stringifySync());
```

Therefore only the exact configured client value:

```txt
reject
```

prevents client-side synchronous fallback after a pool rejection.

## **16.3 Effective high-level behavior**

| Configured `overflow` | Pool pressure result                        | Effective `publishJSON()` behavior                                     |
| --------------------- | ------------------------------------------- | ---------------------------------------------------------------------- |
| `sync`                | Pool stringifies synchronously and resolves | Publish continues; client catch is not entered                         |
| `reject`              | Pool rejects                                | Error is propagated; no compatibility fallback                         |
| `drop`                | Pool rejects the dropped job                | Client catches it, stringifies synchronously, and attempts publication |
| `queue` with capacity | Pool queues and later processes             | Publish waits for queue dispatch                                       |
| `queue` disabled/full | Pool rejects                                | Client stringifies synchronously and attempts publication              |
| Invalid value         | Pool normalizes to `sync`                   | Non-strict client behavior; synchronous processing can occur           |

> **Policy Integration Boundary**
>
> At the `RawNodeRedis.publishJSON()` level, `drop` does not guarantee that the message is dropped. A pool-level drop rejection is converted into a synchronous serialization fallback unless the client’s raw configured overflow value is exactly `reject`.

## **16.4 Errors other than pressure**

The same high-level rule applies to:

* Worker serialization errors.
* Worker timeout.
* Worker abort.
* Worker failure.
* Worker exit.
* Worker post-message failure.
* Pool closing or destruction.
* Worker output-size rejection.

With any configured value other than exact `reject`, the client attempts synchronous `JSON.stringify()` after these errors.

## **16.5 Worker-policy consistency**

Worker-specific options are not applied during the synchronous fallback.

For example:

```js
workerOptions: {
  bigint: 'string',
}
```

does not alter the client’s main-thread fallback.

If worker serialization fails and fallback occurs, native `JSON.stringify()` can still reject the BigInt.

## **16.6 Strict worker-oriented configuration**

The source-supported combination for propagating worker and pool errors rather than falling back is:

```js
json: {
  stringify: {
    enabled: true,
    mode: 'always',
    overflow: 'reject',
  },
}
```

This causes every call to attempt worker serialization unless a per-call option disables it.

It still does not move structured cloning, result processing, Redis encoding, or socket work off the main thread.

---

# **17. Timeout and Abort Semantics**

## **17.1 Scope**

The per-call options:

```txt
timeoutMs
signal
```

are passed only to:

```js
JsonStringifyPool.stringifyToBuffer()
```

They do not apply to the subsequent Redis publish.

## **17.2 Timeout coverage**

The worker-job timeout begins when a pool job is created.

It can include:

* Waiting in the optional pool queue.
* Waiting for worker capacity.
* Worker serialization.
* Worker response delivery.

It does not include:

* The later `publish()` operation.
* Waiting for a Redis reply.
* Dedicated publisher offline-queue delay after serialization.

## **17.3 Timeout error**

```txt
Class: JsonStringifyPoolError
Code: JSON_STRINGIFY_POOL_TIMEOUT
Message: JSON stringify job timed out after <milliseconds>ms
```

## **17.4 Abort errors**

Pre-dispatch:

```txt
Code: JSON_STRINGIFY_POOL_ABORTED
Message: JSON stringify job aborted before dispatch
```

After a job exists:

```txt
Code: JSON_STRINGIFY_POOL_ABORTED
Message: JSON stringify job aborted
```

## **17.5 Abort is not worker cancellation**

For a job already assigned to a worker, abort:

* Removes the job from pool tracking.
* Rejects its Promise.
* Frees its pool capacity accounting.
* Does not send a cancellation message to stop the worker’s active `JSON.stringify()`.

A later worker response is ignored because the job is no longer in that worker’s pending map.

## **17.6 Fallback can override abort intent**

When overflow is not exactly `reject`, a worker abort rejection is caught by `publishJSON()`.

The client then:

1. Runs synchronous `JSON.stringify()`.
2. Attempts to publish the result.

This means an aborted serialization job can still lead to a publication under the compatibility fallback policy.

Use `overflow: 'reject'` when worker-job abort or timeout must stop this high-level method before publication.

## **17.7 Publish stage remains independent**

Even with strict worker rejection:

* An abort after worker serialization succeeds does not abort `publish()`.
* The supplied signal is not attached to the Redis command ticket.
* `opts.timeoutMs` is not a Redis command timeout.

The main publish path uses the client’s configured default command timeout. The dedicated publisher path has no per-publish command Promise.

---

# **18. Redis Request/Reply Separation**

## **18.1 Main-thread JSON serialization**

| Layer                    | Behavior                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------ |
| RawNode Redis serializes | Native `JSON.stringify()`, with top-level undefined converted to literal `undefined` |
| RawNode Redis sends      | `PUBLISH <channel> <serialized-text>`                                                |
| Redis normally replies   | ⚠️ **External Redis behavior:** ordinarily an integer recipient count                |
| RawNode Redis exposes    | Parsed Redis reply                                                                   |

## **18.2 Worker-thread JSON serialization**

| Layer                    | Behavior                                                              |
| ------------------------ | --------------------------------------------------------------------- |
| RawNode Redis serializes | Worker-thread serialization into a transferred UTF-8 Buffer           |
| RawNode Redis sends      | `PUBLISH <channel> <serialized-buffer>`                               |
| Redis normally replies   | ⚠️ **External Redis behavior:** ordinarily an integer recipient count |
| RawNode Redis exposes    | Parsed Redis reply                                                    |

## **18.3 Dedicated publisher route**

| Layer                    | Behavior                                                                       |
| ------------------------ | ------------------------------------------------------------------------------ |
| RawNode Redis serializes | Main-thread or worker path, according to selection                             |
| RawNode Redis sends      | `PUBLISH` through the optional dedicated publisher                             |
| Redis normally replies   | ⚠️ **External Redis behavior:** ordinarily a count unless replies are disabled |
| RawNode Redis exposes    | Synthetic `-1`; no Redis reply is correlated to this publication               |

## **18.4 Serialization errors**

| Layer                    | Behavior                                                                         |
| ------------------------ | -------------------------------------------------------------------------------- |
| RawNode Redis serializes | Serialization fails before `publish()`                                           |
| Redis receives           | No publish from that failed attempt unless compatibility fallback succeeds       |
| RawNode Redis exposes    | Worker/pool error under strict rejection, or a synchronous fallback result/error |

---

# **19. Event Contract**

## **19.1 `json:stringify:offload`**

Payload:

```js
{
  channel,
  thresholdBytes,
}
```

The event fires after the client chooses the worker path and increments its offload counter, but before worker serialization succeeds.

## **19.2 Event meaning**

The event confirms:

* Global worker support was enabled.
* The call was selected for offload.
* The client is about to access the pool.

It does not confirm:

* Pool creation succeeded.
* A worker accepted the job.
* Serialization succeeded.
* The job stayed off the main thread under pressure.
* Redis received the publication.
* The publication received a Redis reply.

## **19.3 Listener behavior**

The event uses `_emitSafe()`.

Therefore:

* Listener exceptions are suppressed.
* An enabled external dispatcher can receive:

```txt
redis:json:stringify:offload
```

## **19.4 No other high-level JSON stringify events**

`RawNodeRedis` does not emit source-defined client events named:

```txt
json:stringify:success
json:stringify:error
json:stringify:fallback
json:stringify:timeout
json:stringify:abort
json:stringify:worker-error
```

The internal pool has its own events, but the client does not forward them.

---

# **20. Metrics and Operational Inspection**

## **20.1 Client metrics**

| Metric                       | Update point                                                          | Exact meaning                                            |
| ---------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------- |
| `jsonStringifyOffloads`      | Before the pool call                                                  | Worker-offload attempts selected by the client           |
| `jsonStringifySyncFallbacks` | Every explicit client-side synchronous path and client catch fallback | Client-side synchronous stringify count                  |
| `publishes`                  | Publishing layer                                                      | Publication attempts after serialization                 |
| `publishBytes`               | Publishing layer                                                      | Estimated serialized payload bytes passed to `publish()` |

## **20.2 Metric naming nuance**

`jsonStringifySyncFallbacks` includes more than pressure fallbacks.

It increments when:

* Worker support is disabled.
* `disableOffload` is true.
* `offload` is false.
* Auto heuristics choose the main thread.
* A pool rejection triggers client fallback.

> **Metric Naming Note**
>
> This field counts client-side synchronous serialization paths, not only recovery fallbacks.

## **20.3 Pool-internal sync fallback**

When the pool itself uses `overflow: 'sync'`, it resolves successfully.

The client therefore:

* Has already incremented `jsonStringifyOffloads`.
* Does not enter its catch block.
* Does not increment `jsonStringifySyncFallbacks`.

Pool-internal metrics record that case as:

```txt
overflowSync
```

## **20.4 Offload count is not success count**

`jsonStringifyOffloads` increments before:

* Pool creation.
* Dispatch.
* Worker success.
* Redis publication.

A failed attempt remains counted.

## **20.5 `metrics()`**

`client.metrics()` exposes:

```js
{
  jsonStringifyOffloads,
  jsonStringifySyncFallbacks,
  // other client metrics...
}
```

It does not include the complete pool metric record as a top-level field.

## **20.6 `pressure()`**

After pool creation:

```js
client.pressure().jsonStringify
```

contains the pool’s `snapshot()`.

Before pool creation:

```js
null
```

The snapshot includes:

* State.
* Per-worker state and load.
* In-flight count.
* Queue depth and bytes.
* Limits.
* Overflow policy.
* Strategy.
* Pool metrics.

## **20.7 `snapshot()`**

```js
client.snapshot().jsonStringify
```

returns:

```js
{
  enabled,
  mode,
  pool,
}
```

`pool` is `null` until lazy creation.

## **20.8 `health()`**

After pool creation:

```js
client.health().jsonStringify
```

can report:

```txt
ok
pressure
degraded
down
closing
closed
destroyed
```

Before pool creation, the field is `undefined`.

## **20.9 `resetMetrics()` boundary**

`RawNodeRedis.resetMetrics()` replaces the client’s metrics record.

It does not call:

```js
JsonStringifyPool.resetMetrics()
```

An already-created pool retains its own accumulated metrics.

---

# **21. Error Model**

## **21.1 Supporting pool error class**

`JsonStringifyPoolError` extends `Error` and can expose:

```txt
name
code
workerIndex
jobId
toBuffer
fatal
cause
valueKind
bytes
```

It is not re-exported from the active package root.

When strict rejection is enabled, instances can still reach callers through `publishJSON()`.

## **21.2 Serialization and pool errors**

| Error / Code                          | Origin                   | Trigger                                                                  | `publishJSON()` exposure                                                           |
| ------------------------------------- | ------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Native `JSON.stringify()` error       | Main-thread serializer   | Circular structure, BigInt, throwing `toJSON()`, or other native failure | Rejected Promise                                                                   |
| `JSON_STRINGIFY_POOL_ABORTED`         | Pool                     | Pre-aborted or later-aborted job                                         | Propagated only with exact `overflow: 'reject'`; otherwise sync fallback attempted |
| `JSON_STRINGIFY_POOL_TIMEOUT`         | Pool                     | Job timer expires                                                        | Same fallback rule                                                                 |
| `JSON_STRINGIFY_POOL_OVERFLOW`        | Pool                     | Capacity, disabled queue, full queue, drop, or ID pressure               | Same fallback rule                                                                 |
| `JSON_STRINGIFY_POOL_CLOSING`         | Pool                     | New job during close                                                     | Same fallback rule                                                                 |
| `JSON_STRINGIFY_POOL_CLOSED`          | Pool                     | New job after close or close-timeout rejection                           | Same fallback rule                                                                 |
| `JSON_STRINGIFY_POOL_DESTROYED`       | Pool                     | Job after destruction or hard cleanup                                    | Same fallback rule                                                                 |
| `JSON_STRINGIFY_POSTMESSAGE_FAILED`   | Pool                     | Worker post-message operation fails                                      | Same fallback rule                                                                 |
| `JSON_STRINGIFY_WORKER_ERROR`         | Pool                     | Worker emits an error                                                    | Same fallback rule                                                                 |
| `JSON_STRINGIFY_WORKER_EXIT`          | Pool                     | Worker exits unexpectedly                                                | Same fallback rule                                                                 |
| `JSON_STRINGIFY_WORKER_RESPAWN_LIMIT` | Pool                     | Worker exceeds respawn budget                                            | Reflected in pool state/events; later jobs can encounter no-worker pressure        |
| `JSON_STRINGIFY_ERROR`                | Worker or pool sync path | General serialization failure                                            | Same fallback rule                                                                 |
| `JSON_STRINGIFY_CIRCULAR`             | Worker                   | Circular policy is `throw`                                               | Same fallback rule                                                                 |
| `JSON_STRINGIFY_BIGINT`               | Worker                   | BigInt policy is `throw`                                                 | Same fallback rule                                                                 |
| `JSON_STRINGIFY_UNSUPPORTED_VALUE`    | Worker                   | Strict or explicit unsupported-value policy                              | Same fallback rule                                                                 |
| `JSON_STRINGIFY_OUTPUT_TOO_LARGE`     | Worker                   | Output exceeds `maxOutputBytes`                                          | Same fallback rule                                                                 |
| `JSON_STRINGIFY_TRANSFER_FAILED`      | Worker                   | Result Buffer transfer fails                                             | Same fallback rule                                                                 |

## **21.3 Publish-stage errors**

After serialization, ordinary publishing errors remain possible.

| Error category                         | Stage                                                          |
| -------------------------------------- | -------------------------------------------------------------- |
| `REDIS_COMMAND_ENCODE_FAILED`          | Serialized payload cannot be encoded for publishing            |
| `REDIS_CLIENT_CLOSED`                  | Client is closing, closed, or destroyed                        |
| `REDIS_COMMAND_TIMEOUT`                | Main-connection publish ticket times out                       |
| Redis reply error                      | Redis rejects the `PUBLISH` command                            |
| Connection/disconnect error            | Main publish loses its connection                              |
| Dedicated publisher connection failure | Reported through publisher lifecycle rather than a Redis reply |

## **21.4 Original worker error can be replaced**

When compatibility fallback is enabled:

1. The worker/pool error is caught.
2. Native synchronous serialization is attempted.
3. If that attempt also throws, the synchronous error becomes the caller-visible rejection.

The original worker error is not attached as the cause by `publishJSON()`.

---

# **22. Worker Failure and Respawn**

## **22.1 Worker failure effects**

When a worker fails:

* It is marked dead.
* Jobs assigned to that worker are rejected.
* Pool failure metrics are updated.
* Worker termination is initiated.
* The pool can become `degraded`.
* A respawn can be scheduled.

## **22.2 Default respawn policy**

```txt
respawn = true
maxRespawnsPerWorker = 10
respawnWindowMs = 60000
respawnBackoffMs = 250
respawnBackoffMaxMs = 5000
```

The delay grows linearly with the number of recent respawns and is capped by `respawnBackoffMaxMs`.

## **22.3 Respawn limit**

After the per-worker budget is exhausted:

* The worker remains dead.
* The pool records `JSON_STRINGIFY_WORKER_RESPAWN_LIMIT`.
* The pool remains degraded or can become down.
* Later jobs can encounter no usable worker and enter overflow handling.

## **22.4 Client event boundary**

Pool worker events are not forwarded through `RawNodeRedis`.

Inspect:

```js
redis.snapshot().jsonStringify.pool
```

or:

```js
redis.health().jsonStringify
```

for public operational state.

---

# **23. Lifecycle and Cleanup**

## **23.1 Graceful client close**

During `RawNodeRedis.close()` the JSON pool is closed after:

* Pub/Sub cleanup.
* Role-pool closure.
* Tracking-cache cleanup.
* Function-manager cleanup.

It is closed before:

* The optional publisher connection.
* The main Redis connection.

The client calls:

```js
await pool.close({ timeoutMs })
```

where `timeoutMs` is the high-level client close timeout.

## **23.2 Pool close behavior**

The pool:

1. Enters `closing`.
2. Rejects new jobs.
3. Continues draining existing queued and in-flight jobs.
4. Initiates worker termination after the queue and in-flight set become empty.
5. Enters `closed`.

If the close timeout expires, it:

* Rejects queued jobs.
* Rejects in-flight jobs.
* Initiates worker termination.
* Marks itself closed.
* Resolves its close operation.

## **23.3 Client fallback on pool-close failure**

If pool close throws, the client attempts:

```js
pool.destroy()
```

The internal pool reference is then set to `null`.

## **23.4 `json.stringify.closeTimeoutMs` precedence**

The option is forwarded to the pool as its own default.

However, client-managed shutdown explicitly passes the high-level `RawNodeRedis.close()` timeout, which takes precedence during ordinary client cleanup.

## **23.5 Hard disconnect**

`RawNodeRedis.disconnect()` calls:

```js
pool.destroy()
```

without awaiting graceful drain.

The pool:

* Rejects queued jobs with `JSON_STRINGIFY_POOL_DESTROYED`.
* Rejects tracked in-flight jobs.
* Initiates worker termination.
* Enters `destroyed`.

## **23.6 Worker termination awaiting**

The pool invokes `worker.terminate()` but does not await the returned termination Promises.

Awaiting `RawNodeRedis.close()` confirms that termination was initiated through the pool’s close path; the current implementation does not await each worker’s termination Promise individually.

## **23.7 Process-liveness impact**

Because client-owned pool workers are referenced by default, failing to close or disconnect a client after the pool has been created can keep the Node.js process active.

---

# **24. Example — Default Main-Thread JSON Publishing**

With no `json.stringify` configuration, worker offload is disabled.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis error:', {
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const subscriberCount = await redis.publishJSON(
    'events:accounts',
    {
      type: 'account.updated',
      accountId: 42,
    },
  );

  console.log({
    subscriberCount,
    pool: redis.snapshot().jsonStringify.pool, // null
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* `JSON.stringify()` runs on the main thread.
* `jsonStringifySyncFallbacks` increments.
* No worker is created.
* The serialized text is sent through `publish()`.
* The normal main-connection route returns Redis’s parsed reply.

---

# **25. Example — Automatic Offload for a Large Array**

The default automatic array threshold is 4096 entries.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  json: {
    stringify: {
      enabled: true,
      mode: 'auto',
      arrayThreshold: 4096,
      overflow: 'reject',
    },
  },
});

redis.on('error', console.error);

redis.on('json:stringify:offload', ({ channel, thresholdBytes }) => {
  console.log('JSON offload selected:', {
    channel,
    thresholdBytes,
  });
});

const records = Array.from(
  { length: 5000 },
  (_, index) => ({
    id: index,
    active: true,
  }),
);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const subscriberCount = await redis.publishJSON(
    'events:bulk-snapshot',
    records,
  );

  const pool = redis.snapshot().jsonStringify.pool;

  console.log({
    subscriberCount,
    poolState: pool?.state,
    workers: pool?.workers.length,
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Array length selects worker offload.
* The pool is constructed lazily.
* Workers are spawned when the pool is constructed.
* The channel is used as the worker shard key.
* Worker output is returned as a Buffer.
* Publication still follows the client’s normal publishing route.

---

# **26. Example — Force Worker Offload for One Small Value**

```js
const subscriberCount = await redis.publishJSON(
  'events:small',
  {
    type: 'heartbeat',
  },
  {
    offload: true,
    timeoutMs: 2_000,
  },
);
```

### **Prerequisite**

The client must have been constructed with:

```js
json: {
  stringify: {
    enabled: true,
  },
}
```

### **Behavior**

* `offload: true` overrides `auto` and `never` modes.
* It does not override global disablement.
* `timeoutMs` covers worker serialization only.
* The Redis publish uses its own timeout and acknowledgement behavior.

---

# **27. Example — Force Main-Thread Serialization for One Call**

```js
const subscriberCount = await redis.publishJSON(
  'events:latency-sensitive',
  {
    type: 'small-event',
    id: 42,
  },
  {
    offload: false,
  },
);
```

This:

* Does not access the pool.
* Ignores configured worker options.
* Increments `jsonStringifySyncFallbacks`.
* Uses native `JSON.stringify()`.

`disableOffload: true` provides the same path and takes precedence even if `offload: true` is also supplied.

---

# **28. Example — BigInt as JSON Text Through Worker Policy**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  json: {
    stringify: {
      enabled: true,
      mode: 'always',
      overflow: 'reject',
      workerOptions: {
        bigint: 'string',
      },
    },
  },
});

redis.on('error', console.error);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const subscriberCount = await redis.publishJSON(
    'events:sequence',
    {
      sequence: 9007199254740993n,
    },
  );

  console.log({ subscriberCount });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Serialized intent**

The BigInt is normalized into a decimal JSON string value before final worker serialization.

### **Limitation**

If the worker path rejects and the configuration permits client-side fallback, native main-thread `JSON.stringify()` does not use the worker’s BigInt policy.

Using exact:

```txt
overflow: reject
```

prevents that compatibility fallback.

---

# **29. Example — Strict Abort Before Worker Dispatch**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
  json: {
    stringify: {
      enabled: true,
      mode: 'always',
      overflow: 'reject',
    },
  },
});

redis.on('error', console.error);

const controller = new AbortController();
controller.abort();

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  try {
    await redis.publishJSON(
      'events:aborted',
      {
        type: 'should-not-publish',
      },
      {
        offload: true,
        signal: controller.signal,
      },
    );
  } catch (error) {
    console.error({
      name: error.name,
      code: error.code,
      message: error.message,
    });
  }
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

The expected source-defined code is:

```txt
JSON_STRINGIFY_POOL_ABORTED
```

With a non-`reject` overflow setting, `publishJSON()` would attempt main-thread fallback after the abort rejection.

---

# **30. Example — Explicit Redis Command Timeout After Manual Serialization**

`publishJSON()` has no option for a per-call Redis command timeout. Its `timeoutMs` belongs to the worker job.

When a per-publication command timeout is required, serialize explicitly and use `sendCommand()`:

```js
const value = {
  type: 'account.updated',
  accountId: 42,
};

const serialized = JSON.stringify(value);
const payload = serialized === undefined
  ? 'undefined'
  : serialized;

const subscriberCount = await redis.sendCommand(
  [
    'PUBLISH',
    'events:accounts',
    payload,
  ],
  {
    timeoutMs: 2_000,
  },
);
```

### **Behavior**

* Serialization occurs synchronously in the application.
* The generic command encoder is used.
* The timeout belongs to the Redis command ticket.
* A timeout after commitment can be ambiguous.
* Retrying can duplicate a publication.

---

# **31. Performance and Resource Characteristics**

## **31.1 Heuristic cost**

Automatic selection avoids pre-serialization.

Source-proven checks include:

* `Buffer.byteLength()` for strings.
* `byteLength` for binary values.
* Array `length`.
* Early-stopping own-key counting for objects.

Own-key counting stops when the configured threshold is reached.

## **31.2 Worker coordination cost**

The worker path adds:

* Structured-clone processing.
* Worker message creation.
* Pending-job tracking.
* Worker scheduling.
* UTF-8 Buffer allocation.
* Result transfer and reconstruction.

Small values can therefore incur more coordination than direct serialization.

## **31.3 Main-thread fallback**

The default overflow policy is:

```txt
sync
```

Pool pressure can cause `JSON.stringify()` to execute on the main thread.

Other pool errors can also cause client-level synchronous fallback.

## **31.4 Worker output limit**

Worker serialization defaults to:

```txt
maxOutputBytes = 64 MiB
```

That limit is checked after JSON text is produced.

The client-side synchronous path has no equivalent JSON-specific output limit. The later Redis encoder’s bulk and command limits still apply.

With non-strict fallback, a worker output-size rejection can be followed by unrestricted synchronous serialization and then normal publish-encoder validation.

## **31.5 Queue memory**

A queued job can retain:

* The original JavaScript value graph.
* The channel/shard key.
* Promise callbacks.
* Timer and signal state.
* Worker options.

The default queue is disabled. Enabling it increases retained memory during worker pressure.

## **31.6 Per-client worker pools**

Each client instance can create its own worker group.

Applications with many duplicate or topology-owned clients should account for the possibility of several independent pools if those clients call `publishJSON()`.

## **31.7 Buffer-list publishing**

After serialization, the optimized publish encoder returns a Buffer list and does not concatenate the complete Redis command into one Buffer.

The worker path supplies its transferred result Buffer directly as the payload part.

## **31.8 No benchmark result**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **32. Security and Operational Safety**

## **32.1 JSON does not provide schema validation**

`publishJSON()` verifies neither:

* Required fields.
* Value types.
* Message version.
* Authorization.
* Payload origin.
* Subscriber expectations.

Serialization success means only that text or a Buffer was produced.

## **32.2 `publishJSONRaw()` trusts the caller**

It can publish:

* Invalid JSON.
* Non-UTF-8 Buffer contents.
* Plain text.
* Compatibility-coerced objects.

Validate or construct the payload before calling it when downstream consumers require JSON.

## **32.3 Worker policies can change data representation**

Options such as:

```txt
bigint: number
maps: object
buffers: base64
errors: message
circular: null
```

change the published representation.

Publishers and subscribers must agree on these conventions.

## **32.4 Worker and sync paths can diverge**

Advanced worker options do not apply to synchronous paths.

A message can have different behavior when:

* Auto heuristics choose the main thread.
* Pool overflow performs sync fallback.
* A worker failure triggers client fallback.
* A per-call option disables offload.

Use strict rejection and deliberate mode selection when representation consistency is more important than compatibility fallback.

## **32.5 Circular replacement can conceal structure**

Replacing circular references with `null` or `[Circular]` loses graph identity.

The result is a lossy JSON projection rather than a reversible serialization.

## **32.6 Main-thread fallback can delay the event loop**

The default compatibility policy permits synchronous fallback under worker pressure and failures.

Do not treat worker enablement as proof that all JSON serialization occurs off-thread.

## **32.7 Serialization abort is not publish cancellation**

The supplied signal controls the worker job only.

After serialization succeeds, the Redis publish proceeds without that signal.

## **32.8 Dedicated publishing hides Redis replies**

When `publish()` is routed through the dedicated publisher, `publishJSON()` resolves with `-1`.

It cannot expose:

* Redis’s subscriber count.
* A Redis command error reply.
* Per-publication acknowledgement.

## **32.9 Non-idempotent retry risk**

`PUBLISH` is classified as a non-idempotent write.

A Redis timeout or disconnect after commitment can be ambiguous. Retrying can produce another message when Redis already processed the first publication.

## **32.10 Process cleanup**

Worker threads can keep the process alive. Close or disconnect every client whose JSON pool has been created.

---

# **33. Code and Integration Mismatches**

## **33.1 “Never block” is not established**

A source comment describes `reject` as a policy that can make the path “never block.”

Executable behavior does not establish a fully non-blocking operation because:

* Heuristics can still select synchronous serialization unless mode or per-call options force offload.
* Worker posting performs main-thread structured cloning.
* Publish encoding and socket admission remain on the main thread.
* Subscriber acknowledgement processing remains part of the Redis client lifecycle.

Use `reject` to prevent client compatibility fallback after pool rejection, not as a guarantee of zero event-loop work.

## **33.2 `publishJSONRaw()` does not verify raw JSON**

The method name and comment describe caller-supplied JSON, but executable code delegates directly to `publish()`.

## **33.3 “Plain object” heuristic is broader**

The own-key heuristic applies to any remaining object type, not only plain objects.

## **33.4 Sync-fallback metric is broader than its name**

`jsonStringifySyncFallbacks` counts all client-side synchronous paths, including deliberate and heuristic choices.

---

# **34. Confirmed Limitations and Edge Cases**

## **34.1 Worker support is disabled by default**

No worker offload occurs unless `json.stringify.enabled` is truthy.

## **34.2 Per-call `offload: true` cannot enable a disabled pool policy**

Global enablement remains required.

## **34.3 Worker creation is lazy but grouped**

The first selected offload constructs the pool and spawns every configured worker.

## **34.4 Constructor threshold zero does not mean zero**

A numeric constructor value of zero falls through to the built-in default because the constructor uses `||`.

## **34.5 Per-call threshold applies only to strings and binary values**

Arrays and objects continue using their separately configured thresholds.

## **34.6 Auto mode can miss large nested objects**

It counts only top-level enumerable own string keys.

## **34.7 Auto mode can offload sparse arrays**

It uses array `length`, not populated-item count.

## **34.8 `publishJSON()` can publish invalid JSON**

Top-level undefined, functions, and symbols use the literal text `undefined` under default behavior.

## **34.9 Strings are serialized again**

An already serialized JSON string becomes a JSON string value. Use `publishJSONRaw()` to avoid double serialization.

## **34.10 Buffers are not raw JSON bytes in `publishJSON()`**

They are JSON-serialized. Use the raw or Buffer publishing APIs for exact bytes.

## **34.11 Advanced worker options are worker-only**

They do not affect the client’s native synchronous serializer or the pool’s native sync fallback.

## **34.12 `drop` is not a high-level drop guarantee**

A pool drop rejection is followed by client sync fallback unless the configured overflow value is exactly `reject`.

## **34.13 `queue` requires a positive queue limit**

The default `maxQueued` is zero.

## **34.14 Queue-byte accounting underestimates objects**

Objects and arrays are assigned an estimated queued byte count of zero.

## **34.15 Worker timeout does not stop active worker computation**

The job is removed from pool tracking; the worker operation itself is not canceled.

## **34.16 Abort can still lead to publication under compatibility fallback**

This occurs when the pool abort rejection is caught and `overflow` is not exact `reject`.

## **34.17 Serialization timeout does not cover Redis publication**

The subsequent `publish()` has independent timeout and delivery semantics.

## **34.18 Worker output limit can be bypassed by fallback**

A worker `maxOutputBytes` rejection can be followed by synchronous serialization when fallback is allowed.

## **34.19 Pool events are not client events**

Worker errors, respawns, queue pressure, and pool timeout events are not forwarded by `RawNodeRedis`.

## **34.20 `resetMetrics()` does not reset pool metrics**

It resets only the high-level client record.

## **34.21 Worker unref settings are not exposed through current client forwarding**

Client-owned workers remain referenced by default.

## **34.22 Client close initiates rather than awaits each worker termination Promise**

The pool calls `worker.terminate()` without awaiting every returned Promise.

## **34.23 A closed client does not reconstruct its old pool on reconnect**

Shutdown sets the internal pool to `null`, but other constructor-owned resources can also have been closed or removed. Create a new client for a fresh complete lifecycle after shutdown.

---

# **35. Chapter Summary**

`publishJSONRaw()` and `publishJSON()` provide two different contracts:

```txt
publishJSONRaw()
    │
    └─► caller already owns payload serialization
         no validation
         no worker access
         publish directly

publishJSON()
    │
    ├─► choose main thread or worker
    ├─► serialize value
    ├─► produce string or UTF-8 Buffer
    └─► delegate to publish()
```

The worker path is controlled by:

```txt
global enablement
mode
per-call override
structural heuristics
pool capacity
overflow policy
worker serialization policy
```

The critical operational rules are:

```txt
Worker support is opt-in and lazy.

Per-call offload cannot override global disablement.

Auto mode uses structural heuristics, not final JSON size.

Worker output is a transferred UTF-8 Buffer.

Serialization timeout and AbortSignal do not control the Redis publish.

Abort does not stop worker computation already in progress.

Only exact overflow "reject" prevents client compatibility fallback.

Worker options do not apply to synchronous fallback.

publishJSON() returns the result of publish(), not the serialized payload.

Main publishing ordinarily exposes Redis’s reply.

Dedicated publishing exposes synthetic -1.

Workers and pool timers can keep the process alive.

Client cleanup owns the worker pool.
```

Reply: “Begin Chapter 11” to continue.
