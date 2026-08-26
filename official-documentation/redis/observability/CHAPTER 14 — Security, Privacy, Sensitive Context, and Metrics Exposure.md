# **RawNode Redis — Observability Documentation**

## **CHAPTER 14 — Security, Privacy, Sensitive Context, and Metrics Exposure**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Primary target: `src/redis/observability/index.js`
> Current component modules: `FlightRecorder.js`, `prometheus.js`, `RedisContext.js`, `RedisHealth.js`, `RedisMetrics.js`
> Supporting current modules: `src/redis/client.js`, `src/redis/security/redaction.js`, `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Introduction**

RawNode Redis Observability stores and exposes operational information inside the current Node.js process.

Depending on how callers use the APIs, that information can include:

```txt
request or job context
metric names and labels
command names
error messages
queue pressure
endpoint metadata
client capabilities
diagnostic event payloads
timestamps and sequence numbers
```

The six observability modules do not implement a general security, privacy, or redaction layer.

They do not:

* Classify sensitive values.
* Detect credentials or personal data.
* Encrypt retained state.
* Authenticate access to snapshots.
* Authorize metrics readers.
* Open a protected diagnostics endpoint.
* Deep-clone or deeply freeze arbitrary payloads.
* Enforce tenant isolation.
* Persist a tamper-evident audit trail.
* Securely erase previously returned data.

The current `RawNodeRedis` client adds **selected command-preview and error redaction before some integration calls**, but this is narrower than complete observability-data sanitization.

> **Core security boundary**
>
> Treat context objects, metric labels, flight-recorder payloads, health reports, and direct formatter inputs as trusted application data. The observability subsystem does not make untrusted or sensitive values safe merely by storing, freezing, snapshotting, or escaping them.

---

# **2. What Security and Privacy Problem Does the Subsystem Address?**

The subsystem primarily addresses operational visibility, not confidentiality or access control.

It nevertheless includes a few source-backed mechanisms that reduce specific risks:

* Metric names and label keys are normalized.
* Normalized metric labels are shallow-frozen.
* Flight-recorder event wrappers are shallow-frozen.
* `RedisContext` stores a shallow-frozen top-level context.
* Flight-record count can be bounded.
* Metric-series count can be bounded under a valid effective configuration.
* Prometheus label values escape backslashes, line feeds, and double quotes.
* Current `RawNodeRedis` integration redacts selected command previews and error fields.

These mechanisms are useful, but their scope is limited.

## **2.1 Challenge 1 — Diagnostic context can contain application secrets**

An async context can contain:

```txt
request IDs
tenant IDs
authorization state
session information
headers
user objects
request objects
service instances
```

`RedisObservability.run()` stores a truthy context value directly.

`RedisObservability.record()` can retain that same context reference inside flight history.

## **2.2 Challenge 2 — Labels are frequently exported**

Metric labels can appear in:

* `RedisMetrics.snapshot()`.
* `RedisObservability.snapshot()`.
* `RedisObservability.prometheus()`.
* `RawNodeRedis.metrics().enterprise`.
* `RawNodeRedis.prometheus()`.

A label containing a Redis key, email address, token, or user identifier can therefore become diagnostic output.

## **2.3 Challenge 3 — Bounded history can still retain large object graphs**

`FlightRecorder.limit` bounds the number of retained event wrappers.

It does not bound the byte size of:

```txt
event.data
attached async context
nested arrays
Buffers
request objects
application service objects
```

## **2.4 Challenge 4 — Health output can disclose infrastructure details**

`RedisHealth` can expose:

* Endpoint host and port.
* Unix-domain socket path.
* TLS-enabled state.
* Protocol and capability flags.
* Pending command count.
* Offline queue size.
* Backpressure state.
* Tombstone count and age.
* Delegated connection-health information.

## **2.5 Challenge 5 — Monitoring output still needs an application security boundary**

The subsystem returns objects and strings.

It does not decide:

```txt
who can read them
which network interface serves them
whether transport encryption is used
whether responses are logged
whether output is cached
whether tenants can see one another’s data
```

---

# **The source provides local observability primitives, not a complete security system.**

## **✓ Source-proven protections**

```txt
selected normalization
selected shallow freezing
selected current-client redaction
count-based retention controls
label-value escaping for three characters
```

## **✘ Not implemented**

```txt
general secret detection
PII classification
deep immutability
encryption
endpoint authentication
endpoint authorization
tenant partitioning
durable audit guarantees
secure erasure
```

---

# **3. Security Posture at a Glance**

| Area                    | Current behavior                                                    | Security consequence                                          |
| ----------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------- |
| Context storage         | Arbitrary caller-supplied value                                     | Sensitive values can remain reachable                         |
| Context immutability    | Raw in `RedisObservability`; shallow-frozen in `RedisContext`       | No deep confidentiality or integrity guarantee                |
| Flight records          | Bounded event count; data retained by reference                     | Large or mutable payloads remain possible                     |
| Metrics                 | Names and label keys normalized; values retained as strings/numbers | Normalization is not redaction                                |
| Cardinality             | Shared `maxSeries` threshold when effective                         | Count limit does not limit label bytes                        |
| Prometheus formatting   | Escapes `\`, LF, and `"` in label values                            | Syntax escaping does not remove secrets                       |
| Health                  | Local state and metadata projection                                 | Can disclose endpoint and workload details                    |
| Client command previews | Selective redaction by current client                               | Coverage is command-specific and incomplete                   |
| Errors                  | Selected client records use reduced `redactError()` output          | Arbitrary secrets in messages can remain                      |
| Network exposure        | No server is created                                                | Applications must supply all access control                   |
| Persistence             | None                                                                | No durable encryption, but process memory still contains data |
| Auditability            | Bounded, mutable-by-reference records                               | Not a durable or tamper-evident audit log                     |

---

# **4. Trust-Boundary and Data-Flow Model**

```txt
application-controlled values
│
├─ context object
│    │
│    ├─► RedisObservability.run()
│    │       └─► raw AsyncLocalStorage store
│    │
│    └─► RedisContext.run()/enter()
│            └─► shallow-merged, top-level-frozen store
│
├─ metric name / labels / values
│    │
│    └─► RedisMetrics
│          ├─► normalize names and label keys
│          ├─► stringify retained label values
│          └─► retain process-local metric series
│
├─ diagnostic payload
│    │
│    └─► RedisObservability.record()
│          ├─► attach current context reference
│          ├─► shallow-copy payload properties
│          └─► FlightRecorder
│                 └─► shallow-frozen event wrapper
│
├─ client-like object
│    │
│    └─► RedisHealth
│          └─► endpoint / capability / pressure reports
│
└─ metric snapshot
     │
     └─► formatPrometheus()
           ├─► escape selected label-value characters
           └─► complete plaintext string
```

No value in this flow is automatically classified as confidential.

---

# **5. Data Exposure Matrix**

| Data                 | Source                           | Stored or returned through               | Copy behavior                           |
| -------------------- | -------------------------------- | ---------------------------------------- | --------------------------------------- |
| Async context        | `run()` caller                   | `current()`, records, facade snapshots   | Usually reference-based                 |
| Record payload       | `record()` caller                | Flight history and snapshots             | Shallow wrapper; nested values retained |
| Event type           | `record()` caller/current client | Flight records                           | Converted to string                     |
| Event timestamp      | `Date.now()`                     | Flight records                           | Primitive number                        |
| Event sequence       | Recorder state                   | Flight records                           | Primitive number                        |
| Metric name          | Metrics caller/current client    | Snapshots and Prometheus                 | Normalized string                       |
| Metric label key     | Metrics caller/current client    | Snapshots and Prometheus                 | Normalized string                       |
| Metric label value   | Metrics caller/current client    | Snapshots and Prometheus                 | Converted to string                     |
| Metric numeric value | Metrics caller/current client    | Snapshots and Prometheus                 | Number or formatter-coerced output      |
| Endpoint             | Client connection                | Dependency and connection-health reports | Delegated object                        |
| Capabilities         | Client                           | Dependency report                        | Delegated object                        |
| Queue pressure       | Client and connection            | Pressure and readiness reports           | New numeric report fields               |
| Error information    | Client/connection                | Flight, health, native metrics           | Depends on integration path             |
| Prometheus text      | Metric snapshot                  | Formatter return                         | Complete plaintext string               |

---

# **6. No General Redaction Exists in the Six Observability Modules**

None of these modules imports or calls the current redaction helpers:

```txt
src/redis/observability/index.js
src/redis/observability/RedisMetrics.js
src/redis/observability/FlightRecorder.js
src/redis/observability/prometheus.js
src/redis/observability/RedisContext.js
src/redis/observability/RedisHealth.js
```

The following operations do **not** perform secret detection:

```js
observability.run(context, handler);
observability.record(type, payload);

metrics.inc(name, value, labels);
metrics.set(name, value, labels);
metrics.add(name, value, labels);
metrics.observe(name, value, labels);

flight.record(type, data);

redisContext.run(context, handler);
redisContext.enter(context);

formatPrometheus(snapshot);

health.snapshot();
```

## **6.1 Normalization is not redaction**

`RedisMetrics` replaces unsupported characters in metric names and label keys with `_`.

It does not inspect whether a name or value contains:

```txt
password
token
secret
email address
Redis key
session ID
personal identifier
```

## **6.2 Freezing is not redaction**

`Object.freeze()` prevents certain top-level modifications.

It does not hide or remove values.

## **6.3 Escaping is not redaction**

Prometheus label escaping preserves selected quoted-string syntax.

It does not remove the label value.

---

# **7. `RedisObservability.run()` Context Privacy**

## **7.1 Truthy context objects are stored directly**

The facade delegates:

```js
this.context.run(context || {}, fn);
```

For a truthy object:

```js
observability.current() === context
```

inside the active scope.

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability =
  new RedisObservability();

const context = {
  requestId: 'req-42',
};

observability.run(context, () => {
  console.log(
    observability.current() === context,
  );
  // true
});
```

The facade does not:

* Clone the object.
* Freeze the object.
* Redact properties.
* Restrict property names.
* Restrict object size.

## **7.2 Mutations remain visible**

```js
const context = {
  stage: 'start',
};

observability.run(context, () => {
  observability.current().stage =
    'complete';
});

console.log(context.stage);
// 'complete'
```

This is unsuitable as an immutable audit-context model.

## **7.3 Context should not contain complete request objects**

A context containing a complete request or service object can retain:

* Headers.
* Cookies.
* Authentication state.
* Body data.
* Socket-related objects.
* Large application graphs.

When the context is attached to a flight record, that graph can remain reachable after the callback ends.

## **7.4 Context is not transmitted automatically**

The context remains process-local unless application code explicitly exports or serializes it.

It is not automatically:

* Added to Redis command arguments.
* Sent to the Redis server.
* Added to Pub/Sub messages.
* Added to worker messages.
* Added to HTTP headers.
* Added to metric labels.
* Added to Prometheus output.

---

# **8. `RedisObservability.record()` and Sensitive Payloads**

The facade creates:

```js
{
  context: this.current(),
  ...payload,
}
```

and passes the result to `FlightRecorder.record()`.

## **8.1 Payload properties are shallow-copied**

The outer payload object is not retained as the generated `data` object.

Its enumerable properties are copied into a new object.

Nested values remain references.

```js
const details = {
  token: 'sensitive-value',
};

observability.record(
  'operation',
  {
    details,
  },
);

details.token = 'changed';

console.log(
  observability.flight
    .recent(1)[0]
    .data.details.token,
);
// 'changed'
```

## **8.2 A payload `context` property overrides the active context**

The payload spread occurs after the initial context field.

```js
observability.run(
  {
    requestId: 'active-request',
  },
  () => {
    observability.record(
      'operation',
      {
        context: {
          source: 'payload',
        },
      },
    );
  },
);

console.log(
  observability.flight
    .recent(1)[0]
    .data.context,
);
// { source: 'payload' }
```

> **Context-integrity warning**
>
> The field name `context` is not reserved. A payload can replace, remove, or substitute the active correlation context.

## **8.3 Record payload getters can execute**

Object spread reads enumerable properties.

A payload getter or Proxy trap can execute application-controlled code or throw synchronously.

```js
const payload = {
  get detail() {
    throw new Error(
      'detail access failed',
    );
  },
};

observability.record(
  'operation',
  payload,
);
// Throws synchronously.
```

Use trusted diagnostic payload objects.

---

# **9. `RedisContext` Security Semantics**

`RedisContext` creates a new top-level context object:

```js
Object.freeze({
  ...(parent || {}),
  ...(context || {}),
});
```

This differs from the raw facade context but does not create deep immutability.

## **9.1 The merged top-level object is frozen**

```js
const current =
  redisContext.enter({
    requestId: 'req-42',
  });

console.log(
  Object.isFrozen(current),
);
// true
```

## **9.2 Nested values remain mutable**

```js
const details = {
  role: 'reader',
};

redisContext.run(
  {
    details,
  },
  () => {
    details.role = 'writer';

    console.log(
      redisContext.get()
        .details.role,
    );
    // 'writer'
  },
);
```

## **9.3 Top-level freezing is not an authorization guarantee**

A frozen context field such as:

```js
{
  role: 'admin',
}
```

does not prove that the value is trustworthy.

The value remains caller-provided.

`RedisContext` performs no:

* Authentication.
* Authorization.
* Signature validation.
* Schema validation.
* Tenant-membership validation.

Do not make access-control decisions merely because a context object is frozen.

## **9.4 Source objects are not frozen**

The parent and supplied context objects remain independently mutable.

Only the newly merged store is frozen.

## **9.5 Getters and proxies execute during merging**

Object spread can invoke:

* Property getters.
* Proxy `ownKeys` behavior.
* Proxy property access.
* Custom object behavior.

`run()` and `enter()` provide no isolation around such code.

---

# **10. `RedisContext.enter()` Scope Leakage**

`enter()` uses:

```js
AsyncLocalStorage.enterWith()
```

and returns the entered object.

It does not provide a restoration handle.

```txt
enter(context)
    │
    ├─► changes current execution context
    └─► no wrapper-owned automatic restore
```

An incorrectly placed call can associate later asynchronous work with the wrong:

```txt
request
tenant
job
trace
user
```

> ⚠️ **External Node.js behavior**
>
> The exact propagation boundary is controlled by Node.js `AsyncLocalStorage.enterWith()`.

Use `run()` when a bounded callback scope is available.

---

# **11. `RedisContext.bind()` and Data Retention**

`bind()` returns a closure that retains:

```txt
RedisContext instance
callback function
captured context reference
```

## **11.1 Bound callbacks can extend context lifetime**

```js
let bound;

redisContext.run(
  {
    requestId: 'req-42',
    details: {
      category: 'private',
    },
  },
  () => {
    bound = redisContext.bind(
      () => redisContext.get(),
    );
  },
);
```

As long as `bound` remains reachable, its captured context can remain reachable.

## **11.2 No disposer is provided**

The wrapper has no:

```txt
dispose()
close()
unbind()
release()
```

method.

Applications must remove bound functions from external callback registries and release their own references.

## **11.3 Captured nested values remain mutable**

The captured top-level object may be frozen, but nested references remain mutable.

---

# **12. Shared `redisContext` and Isolation**

`redisContext` is one module-level singleton.

Code importing the same evaluated module instance uses one `RedisContext` object.

This does not create automatic security isolation between:

```txt
application modules
services inside one process
tenants using the same context instance
```

The active store remains execution-path-specific, but every caller with access to the singleton can call:

```js
redisContext.get();
redisContext.enter(...);
redisContext.run(...);
```

Construct separate `RedisContext` instances when separate context domains are required by the application.

The module itself does not enforce tenant separation.

---

# **13. `FlightRecorder` Confidentiality and Integrity**

## **13.1 Record count is bounded; data size is not**

A valid positive `limit` bounds retained event count.

It does not bound the size of:

```js
event.data
```

One retained event can reference a large Buffer or object graph.

## **13.2 Only the outer event is frozen**

```js
const data = {
  state: 'created',
};

const event =
  flight.record(
    'operation',
    data,
  );

console.log(
  Object.isFrozen(event),
);
// true

console.log(
  Object.isFrozen(event.data),
);
// false
```

## **13.3 Data is retained by reference**

```js
data.state = 'changed';

console.log(event.data.state);
// 'changed'
```

A flight record is not an immutable point-in-time copy.

## **13.4 Returned records remain accessible after clear**

```js
const event =
  flight.record('operation');

flight.clear();

console.log(event.type);
// 'operation'
```

`clear()` removes the recorder’s current references.

It does not revoke references already held by:

* The result of `record()`.
* A `recent()` result.
* A snapshot.
* Other application objects.

## **13.5 Overwrite is not secure deletion**

When the ring overwrites an older slot, the recorder stops retaining that event.

The event can remain reachable elsewhere.

## **13.6 Sequence and timestamps disclose activity patterns**

Even with minimal payloads, records expose:

```txt
event ordering
event type
wall-clock timestamp
record sequence
```

These values can reveal operational behavior.

---

# **14. `FlightRecorder` Is Not an Audit Log**

`FlightRecorder` lacks several properties expected from a durable audit system.

| Audit property                | Current status                |
| ----------------------------- | ----------------------------- |
| Durable persistence           | ❌ Not implemented             |
| Append-only storage           | ❌ Old entries are overwritten |
| Tamper evidence               | ❌ Not implemented             |
| Deep immutability             | ❌ Not implemented             |
| Authenticated writer identity | ❌ Not implemented             |
| Secure deletion policy        | ❌ Not implemented             |
| Cross-process aggregation     | ❌ Not implemented             |
| Delivery acknowledgement      | ❌ Not implemented             |
| Export retry                  | ❌ Not implemented             |
| Guaranteed retention duration | ❌ Not implemented             |

The current client’s external event-dispatch integration also swallows listener exceptions and asynchronous dispatcher rejections.

It must not be treated as a guaranteed audit-delivery path.

---

# **15. Metric Names and Labels**

## **15.1 Names and keys are normalized, not hidden**

The sanitizer preserves:

```txt
A–Z
a–z
0–9
_
:
```

and replaces other matched characters with `_`.

A secret remains a secret even when punctuation is replaced.

## **15.2 Label values are retained as strings**

Except for:

```txt
undefined
null
empty string
```

label values are converted using:

```js
String(value)
```

A token, email address, Redis key, or session ID therefore remains visible as a string.

## **15.3 Objects can expose data through string conversion**

```js
metrics.inc(
  'operations_total',
  1,
  {
    detail: {
      toString() {
        return 'private-data';
      },
    },
  },
);
```

The stored label becomes:

```js
{
  detail: 'private-data',
}
```

Custom conversion hooks execute synchronously.

## **15.4 No label-length limit exists**

The registry does not constrain:

* Label-key length.
* Label-value length.
* Metric-name length.
* Internal series-key length.

A finite series count does not guarantee bounded bytes.

## **15.5 Dynamic labels can exhaust the shared budget**

A distinct normalized label set consumes another series position.

Untrusted values such as:

```txt
request ID
user ID
session ID
full Redis key
random token
timestamp
raw error message
```

can consume the budget rapidly.

Once full, later new series are denied regardless of their operational importance.

## **15.6 Sanitization collisions can corrupt observability meaning**

These keys normalize to the same result:

```txt
http-method
http.method
http/method
```

The normalized key is:

```txt
http_method
```

Within one supplied label object, a later processed colliding key overwrites the earlier normalized value.

Distinct metric names can also normalize into one metric family.

This can merge measurements unintentionally.

---

# **16. `maxSeries` Is Not a Complete Denial-of-Service Control**

The constructor computes:

```js
Math.max(
  32,
  Number(options.maxSeries || 4_096),
);
```

## **16.1 Valid finite threshold**

With a finite effective value, new series are rejected once the shared counter/gauge/histogram budget is reached.

Existing series continue updating.

## **16.2 `maxSeries: 0` does not disable metrics**

Numeric zero falls back to:

```txt
4096
```

## **16.3 A truthy nonnumeric value can remove the effective bound**

```js
new RedisMetrics({
  maxSeries: 'invalid',
});
```

produces:

```js
metrics.maxSeries === NaN
```

The comparison:

```js
total >= NaN
```

never rejects a series.

## **16.4 Infinity also removes the finite bound**

```js
maxSeries: Infinity
```

permits every finite current series count.

## **16.5 Count does not control entry size**

Even with a valid threshold:

```txt
series count may be bounded
label and name bytes remain unbounded
histogram bucket arrays remain caller-controlled
snapshot size remains data-dependent
```

Validate configuration and control label inputs outside this class.

---

# **17. Metric Snapshots and Mutable Internals**

## **17.1 Public snapshots copy metric entry structures**

`RedisMetrics.snapshot()` creates new:

* Counter entry objects.
* Gauge entry objects.
* Histogram entry objects.
* Label objects.
* Histogram bucket arrays.
* Histogram count arrays.

Changing a normal snapshot does not mutate the retained registry.

## **17.2 Internal Maps remain runtime-visible**

These fields are directly accessible:

```txt
counters
gauges
histograms
```

They are **visible but unstable**.

Direct mutation can bypass:

* Name normalization.
* Label normalization.
* Label freezing.
* Series admission.
* Drop accounting.
* Expected entry shape.

It can also insert unsanitized names or labels that the Prometheus formatter later emits directly.

Do not expose the component instance itself to untrusted extension code.

---

# **18. Prometheus Output Exposure**

`formatPrometheus()` returns plaintext containing:

```txt
metric names
label keys
label values
counter values
gauge values
histogram distributions
```

## **18.1 Label escaping is limited and source-specific**

The formatter escapes:

| Input        | Output |
| ------------ | ------ |
| Backslash    | `\\`   |
| Line feed    | `\n`   |
| Double quote | `\"`   |

It does not perform general secret removal.

## **18.2 Direct formatter input is trusted**

The formatter emits:

```js
entry.name
```

and label keys directly.

It does not sanitize or validate them.

A direct caller that supplies untrusted metric names or label keys can produce malformed or structurally misleading text.

The normal `RedisMetrics` path sanitizes names and label keys before snapshot creation.

## **18.3 Carriage returns and other control characters are not explicitly escaped**

The formatter contains no explicit replacement for:

```txt
carriage return
tab
other control characters
```

Do not treat it as a general-purpose serializer for arbitrary untrusted snapshots.

## **18.4 Repeated and conflicting type declarations are not detected**

The formatter can emit:

```txt
one name as both counter and gauge
duplicate samples
repeated # TYPE declarations
```

This is primarily an integrity and monitoring-correctness concern.

## **18.5 Output size is not bounded**

No formatter option limits:

```txt
series count
histogram bucket count
label length
line count
response bytes
```

The final string is built synchronously.

---

# **19. Prometheus Output Does Not Include Every Diagnostic Value**

`RedisObservability.prometheus()` reads only the metrics snapshot.

It does not include:

* Async context.
* Flight-recorder events.
* Health reports.
* Connection snapshots.
* Ticket details.
* Native client `lastError`.

This creates a narrower exposure surface than a complete diagnostics snapshot.

However, custom metric labels can still contain sensitive information.

---

# **20. `RedisHealth` Information Disclosure**

`RedisHealth` produces operational reports from a client-like object.

It applies no redaction.

## **20.1 Dependency report**

The dependency report can include:

```js
{
  endpoint,
  capabilities,
}
```

With the current standalone client and connection, endpoint metadata includes:

```txt
host
port
path
TLS-enabled boolean
```

The current endpoint object does not include username or password values.

## **20.2 Current capability metadata**

The current `RawNodeRedis.capabilities()` report includes information such as:

```txt
standalone / cluster / sentinel mode
protocol version
RESP3 state
TLS-enabled state
whether ACL credentials are configured
client-tracking state
feature availability
role-pool availability
```

It reports booleans and mode values rather than the credential values themselves.

These fields can still aid infrastructure reconnaissance.

## **20.3 Readiness connection report**

`RedisHealth.readiness()` passes through:

```js
connection.health()
```

The current connection-health shape includes:

```txt
connection status
backpressure
offline queue count and bytes
write-batch state
reconnect attempts
endpoint
last error
```

## **20.4 Pressure report**

The pressure report exposes:

```txt
pending command count
pending ratio
offline queue length
offline queue bytes
offline ratio
backpressure state
tombstone count
oldest tombstone age
tombstone ratio
```

These values can disclose workload volume and failure conditions.

## **20.5 Custom client-like objects can return arbitrary values**

`RedisHealth` does not validate or clone values returned by:

```txt
connection.health()
connection.endpoint()
client.capabilities()
```

A custom integration can accidentally expose additional sensitive data.

## **20.6 Health is not a security probe**

`liveness()`, `readiness()`, and `dependency()` do not authenticate Redis or verify an authorization policy.

`dependency()` sends no `PING`.

Do not use these results as proof of:

```txt
network trust
credential validity
TLS authenticity
server identity
authorization
```

---

# **21. Error-Message Exposure**

## **21.1 Observability modules do not redact errors**

A caller can place an arbitrary error object into:

```js
observability.record(
  'operation:error',
  {
    error,
  },
);
```

The complete supplied reference is retained unless the caller reduces it first.

## **21.2 Current client applies selective error reduction**

For selected flight records, the current `RawNodeRedis` integration calls:

```js
redactError(error)
```

The returned object includes:

```js
{
  name,
  code,
  message,
  command?,
  delivery?,
  ambiguous?,
}
```

It omits fields such as:

```txt
stack
cause
details
pending
ticketId
arbitrary custom fields
```

unless incorporated into the retained message.

## **21.3 Error-message redaction is AUTH-specific**

The current message replacement recognizes text shaped like:

```txt
AUTH <token>
AUTH <username> <password>
```

Other secrets embedded in an error message are not automatically removed.

Examples that are not generally detected include:

```txt
application tokens
URLs with credentials
custom command payloads
personal data
arbitrary configuration values
```

## **21.4 Native client health can expose unredacted last errors**

The current client and connection retain selected `lastError` objects containing error messages.

These can appear through broader:

```txt
client.metrics()
client.health()
client.snapshot()
connection.health()
connection.snapshot()
```

surfaces.

`RedisHealth.readiness().connection` can therefore pass through a connection `lastError`.

---

# **22. Current `RawNodeRedis` Command-Preview Redaction**

The current client sets:

```js
this._redactEvents =
  observability.redact !== false;
```

Redaction is therefore enabled for command previews unless explicitly disabled through:

```js
{
  observability: {
    redact: false,
  },
}
```

> **Configuration distinction**
>
> The current command-preview path reads `options.observability.redact`. It does not read `options.security.redact`. The six observability components themselves read neither option.

## **22.1 Preview redaction is client integration behavior**

The redaction helper is called before selected command previews are assigned to tickets or client event payloads.

`RedisMetrics`, `FlightRecorder`, and `RedisContext` do not call it.

## **22.2 Current automatic flight records do not include `argsPreview`**

The documented current standalone client flight records include fields such as:

```txt
command
ticketId
durationMs
delivery
ambiguous
redacted error
pipeline count
```

They do not currently include the command argument preview.

The separate client-level `command:start` event does include `argsPreview`.

## **22.3 Disabling preview redaction exposes a shallow argument copy**

When disabled, the current client uses:

```js
args.slice()
```

This copies the array but not nested objects or Buffer contents.

Do not disable preview redaction in an environment where client events or dispatchers can expose command arguments.

---

# **23. Exact Current Command-Redaction Coverage**

The adjacent `redactRedisCommand()` helper is a command-specific positional redactor.

It is not a general Redis command parser.

| Command or pattern   | Current replacement behavior                                                             |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `AUTH`               | Replaces every argument after the command                                                |
| `HELLO ... AUTH ...` | Replaces up to the two arguments following the `AUTH` token                              |
| `SET`                | Replaces argument index `2`, normally the value                                          |
| `GETSET`             | Replaces argument index `2`, normally the value                                          |
| `APPEND`             | Replaces argument index `2`, normally the appended value                                 |
| `PUBLISH`            | Replaces argument index `2`, normally the message                                        |
| `SPUBLISH`           | Replaces argument index `2`, normally the message                                        |
| `SETEX`              | Replaces argument index `2`, which is normally the TTL                                   |
| `PSETEX`             | Replaces argument index `2`, which is normally the TTL                                   |
| `MSET` / `MSETNX`    | Replaces alternating arguments beginning at index `2`                                    |
| `HSET` / `HMSET`     | Replaces alternating arguments beginning at index `3`                                    |
| `XADD`               | Uses a positional heuristic beginning around index `3`, then replaces alternating values |
| `EVAL` / `EVAL_RO`   | Replaces the script body at index `1` with `[lua]`                                       |
| `FUNCTION LOAD`      | Replaces argument index `2` with `[function-library]`                                    |
| `CONFIG SET`         | Replaces argument index `3`                                                              |
| Other commands       | Returned without command-specific replacements                                           |

## **23.1 Keys, channels, and field names often remain visible**

For supported commands, the current helper generally preserves:

```txt
command name
Redis key
channel
hash field name
stream field name
option names
```

This is useful for diagnostics but can still be sensitive.

## **23.2 `SETEX` and `PSETEX` limitation**

The source replaces argument index `2`.

For the common shape:

```txt
SETEX key seconds value
PSETEX key milliseconds value
```

index `2` is the expiration value, while the payload is at index `3`.

The current helper therefore does not redact the normal payload position for these two commands.

> **Current redaction limitation**
>
> Do not assume that `SETEX` or `PSETEX` command previews are fully payload-redacted by the current positional helper.

## **23.3 `XADD` uses a heuristic**

The helper does not implement a complete `XADD` grammar parser.

Complex option layouts should not be assumed to have every field value redacted correctly.

## **23.4 Unknown and custom commands are unchanged**

Module commands, custom server commands, and new Redis commands not covered by the helper retain their original preview arguments.

---

# **24. No Automatic Key Hashing**

The adjacent security module exports:

```js
hashKeyForTelemetry(key)
```

but the current observability modules and standalone client instrumentation do not call it.

Therefore:

* Redis keys are not automatically hashed before custom metric labeling.
* Keys are not automatically hashed before custom flight recording.
* Async context fields are not automatically hashed.
* Health endpoint values are not hashed.

Any hashing policy must be applied explicitly by application integration code before values enter observability state.

---

# **25. Client Events, Flight Records, and External Dispatchers**

The current client has two distinct operational channels:

```txt
EventEmitter / external event dispatcher
FlightRecorder
```

They do not have identical payloads or guarantees.

## **25.1 Client event payloads can be broader**

The current `command:start` client event contains:

```js
{
  command,
  pending,
  argsPreview,
  ticketId,
}
```

The corresponding flight record contains only:

```js
{
  context,
  command,
  ticketId,
}
```

## **25.2 External dispatch is application-provided**

When current client observability dispatch is enabled and an event dispatcher is supplied, `_emitSafe()` can invoke:

```txt
dispatcher.dispatch("redis:<event>", payload)
```

or:

```txt
dispatcher.emit("redis:<event>", payload)
```

The dispatcher can transport data outside the process, but that behavior belongs to the supplied dispatcher—not to the observability subsystem.

## **25.3 Dispatcher failures are swallowed**

The current client catches:

* Synchronous listener exceptions.
* Synchronous dispatcher exceptions.
* Rejected Promises returned by `dispatch()`.

No retry, persistence, or failure record is guaranteed.

This event path must not be treated as a reliable audit channel.

## **25.4 Redaction coverage follows each payload’s construction**

A redacted command preview does not sanitize:

* Async context.
* Arbitrary custom event fields.
* Arbitrary flight payloads.
* Metric labels.
* Health reports.
* Custom dispatcher-added metadata.

---

# **26. What Observability Data Is Sent to Redis?**

## **None by These Modules**

| Observability data   | Automatically sent to Redis? |
| -------------------- | ---------------------------: |
| Async context        |                           No |
| Metric names         |                           No |
| Metric labels        |                           No |
| Metric values        |                           No |
| Flight records       |                           No |
| Health reports       |                           No |
| Prometheus text      |                           No |
| Diagnostic snapshots |                           No |

The current `RawNodeRedis` client sends Redis commands through its command and connection layers.

The observability data documented here remains local unless application code explicitly exports it.

---

# **27. HTTP and Network Access Control**

## **Not Applicable Inside This Subsystem**

The observability modules do not create an HTTP server or network listener.

They therefore implement no:

```txt
route authentication
route authorization
TLS certificate
CORS policy
IP allowlist
session validation
rate limit
response cache policy
content-security policy
```

An application-owned route that returns:

```js
redis.prometheus();
redis.diagnostics().snapshot();
redis.health();
redis.snapshot();
```

must apply its own access controls.

## **27.1 Different reports have different sensitivity**

| Surface                    | Typical exposure                                               |
| -------------------------- | -------------------------------------------------------------- |
| Prometheus text            | Metric names, labels, values, distributions                    |
| Enterprise metric snapshot | Same measurements plus registry metadata                       |
| Flight history             | Context, event payloads, errors, command names, timestamps     |
| Health probes              | Endpoint, capabilities, pressure, connection metadata          |
| Full client health         | Broader connection and subsystem status                        |
| Full client snapshot       | Broad client, connection, feature, metrics, and pressure state |

Flight history and full client snapshots generally carry a broader data surface than Prometheus text.

---

# **28. Encryption and Persistence**

## **Not Applicable as Built-In Features**

The six observability modules do not persist data to:

```txt
files
Redis keys
databases
remote collectors
object storage
```

They therefore provide no persistence encryption.

However, the values remain in process memory while reachable.

They can still appear in:

* Heap snapshots.
* Core dumps.
* Debugger inspection.
* Application logs.
* HTTP responses.
* External event dispatch.
* Monitoring scrapes.
* Error reporting integrations.

No memory-scrubbing API is implemented.

---

# **29. Tenant Isolation**

The subsystem does not understand tenants.

A single `RedisObservability` instance has:

```txt
one metrics registry
one flight recorder
one raw context storage
```

Metric and flight state is shared by every caller using that instance.

Async context values are execution-path-specific, but:

* The recorder combines events from all callers.
* Metrics aggregate across all callers unless labels separate them.
* Snapshots contain the shared component state.
* No per-tenant authorization is applied.
* No per-tenant clearing operation exists.

Adding a tenant identifier as a metric label can create high cardinality and expose the identifier.

The module provides no automatic tenant-safe partition strategy.

---

# **30. Untrusted JavaScript Objects**

Several APIs execute ordinary JavaScript conversion and enumeration behavior.

| API                           | Potential caller-controlled execution                 |
| ----------------------------- | ----------------------------------------------------- |
| `RedisObservability.record()` | Payload getters and Proxy traps during object spread  |
| `RedisContext.run()`          | Parent/context getters and Proxy traps during spread  |
| `RedisContext.enter()`        | Same as `run()`                                       |
| `RedisMetrics` methods        | `Object.keys()`, label getters, `String()` conversion |
| `FlightRecorder.record()`     | Event-type string conversion                          |
| `formatPrometheus()`          | Snapshot getters, iteration, label conversion         |
| `RedisHealth` methods         | Client getters and method calls                       |

These APIs are not sandbox boundaries.

A hostile Proxy, getter, iterator, or conversion hook can:

* Throw synchronously.
* Perform side effects.
* Consume CPU.
* Return unexpectedly large strings.
* Mutate external state.

Use trusted plain objects at observability boundaries.

---

# **31. Memory-Exhaustion Boundaries**

## **31.1 Metrics**

Potential growth sources include:

```txt
series count
metric-name length
label-key length
label-value length
histogram bucket count
snapshot retention
Prometheus output strings
```

`maxSeries` controls only admitted entry count when its effective value is valid and finite.

## **31.2 Flight history**

Potential growth sources include:

```txt
ring capacity
event-type length
data object graph
attached context graph
externally retained snapshots
```

`limit` controls only the number of event references held by the current ring.

## **31.3 Bound callbacks and timers**

`RedisContext.bind()` closures can retain context graphs.

`RedisMetrics.startTimer()` closures retain:

```txt
metrics instance
metric name
base labels
start time
```

Neither closure type has a disposer.

## **31.4 Health collection**

Large pending queues increase tombstone-scan work in the current client integration.

This is primarily an availability and event-loop concern rather than confidentiality.

---

# **32. Reset and Clear Are Not Secure Erasure**

## **32.1 `RedisMetrics.reset()`**

Reset clears the current Maps and restarts metric age accounting.

It does not:

* Scrub old snapshots.
* Invalidate Prometheus strings.
* Clear external references.
* Overwrite retained strings in memory.
* Cancel timer closures.

## **32.2 `FlightRecorder.clear()`**

Clear replaces the ring array and resets its cursor and size.

It does not:

* Reset sequence.
* Revoke returned event objects.
* Mutate event data.
* Clear external snapshots.
* Guarantee immediate memory reclamation.

## **32.3 Context completion**

When `run()` ends, the store is no longer active for the caller’s current execution path.

Application-held references and flight-record references remain valid.

> ⚠️ **External JavaScript behavior**
>
> Garbage-collection timing and memory reclamation are controlled by the runtime.

---

# **33. Snapshot Integrity and Mutability**

| Return surface                  | Outer object               | Nested data                                           |
| ------------------------------- | -------------------------- | ----------------------------------------------------- |
| `RedisMetrics.snapshot()`       | New mutable object         | Metric entries and histogram arrays are copied        |
| `FlightRecorder.record()`       | Shallow-frozen event       | `data` is retained by reference                       |
| `FlightRecorder.recent()`       | New mutable array          | Existing event references                             |
| `FlightRecorder.snapshot()`     | New mutable wrapper        | Existing event and data references                    |
| `RedisObservability.snapshot()` | New mutable wrapper        | Metrics copied; flight/context partly reference-based |
| `RedisContext.get()`            | Frozen top-level store     | Nested values remain mutable                          |
| `RedisHealth` reports           | New mutable wrappers       | Delegated nested values may be references             |
| `formatPrometheus()`            | Immutable string primitive | No object reference retained                          |

No returned surface provides a universal deep-immutability guarantee.

---

# **34. Source-Valid Data-Minimization Pattern**

```js
import {
  RedisObservability,
} from 'rawnode-redis/observability';

const observability =
  new RedisObservability({
    prefix: 'orders_redis',
    maxSeries: 256,
    limit: 128,
  });

await observability.run(
  {
    // Compact correlation fields only.
    requestId: 'req-42',
    component: 'orders-cache',
  },
  async () => {
    observability.metrics.inc(
      'cache_lookups_total',
      1,
      {
        outcome: 'hit',
      },
    );

    observability.record(
      'cache:lookup',
      {
        keyCategory: 'session',
        outcome: 'hit',
      },
    );
  },
);

const snapshot =
  observability.snapshot();

console.log(
  snapshot.flight.recent,
);

// Optional retained-state cleanup.
observability.metrics.reset();
observability.flight.clear();
```

This pattern deliberately excludes:

```txt
raw Redis value
full Redis key
password
session token
authorization header
complete request object
complete user object
```

Cleanup reduces current component retention but does not securely erase previously returned values.

---

# **35. Source-Valid Controlled-Label Pattern**

```js
import {
  RedisMetrics,
} from 'rawnode-redis/observability';

const metrics =
  new RedisMetrics({
    prefix: 'application_redis',
    maxSeries: 128,
  });

const allowedOutcomes =
  new Set([
    'resolved',
    'rejected',
  ]);

function recordOutcome(outcome) {
  const normalized =
    allowedOutcomes.has(outcome)
      ? outcome
      : 'unknown';

  return metrics.inc(
    'operations_total',
    1,
    {
      outcome: normalized,
    },
  );
}

recordOutcome('resolved');

console.log(
  metrics.snapshot(),
);

metrics.reset();
```

The label value is restricted by application logic before it enters the registry.

`RedisMetrics` itself does not enforce the allowlist.

---

# **36. Current Client Redaction Configuration**

The current package exposes `RawNodeRedis` from the package root.

```js
import {
  RawNodeRedis,
} from 'rawnode-redis';

const redis =
  new RawNodeRedis({
    autoConnect: false,
    lazyConnect: true,

    observability: {
      enabled: true,
      metrics: true,

      // Current command-preview redaction
      // remains enabled unless exactly false.
      redact: true,

      historyLimit: 128,
    },
  });

redis.on('error', (error) => {
  console.error(error);
});

try {
  const diagnostics =
    redis.diagnostics().snapshot();

  console.log(diagnostics);
} finally {
  await redis.close({
    drain: false,
  });
}
```

`observability.redact: true` does not sanitize:

* Manually supplied context.
* Custom flight payloads.
* Custom metric labels.
* Custom formatter snapshots.
* Health metadata.
* Arbitrary error messages.

---

# **37. Operational Exposure Guidance**

| Data source             | Source-valid handling                                                   |
| ----------------------- | ----------------------------------------------------------------------- |
| Async context           | Keep fields compact; omit secrets and complete request objects          |
| Metric labels           | Use bounded value sets; omit raw identifiers and payloads               |
| Flight data             | Record selected diagnostic fields rather than complete objects          |
| Error data              | Reduce or redact before calling `record()` directly                     |
| Prometheus text         | Expose only through an application-owned protected route                |
| Health reports          | Treat endpoint, queue, and capability fields as operationally sensitive |
| Client event dispatcher | Review payload construction and redaction before external transport     |
| Returned snapshots      | Retain only for the application-defined diagnostic lifetime             |
| Component instances     | Do not expose mutable internals to untrusted plugins                    |
| Reset/clear             | Use for state management, not as a secure-erasure guarantee             |

---

# **38. Error and Failure Behavior**

The observability modules define no general security-error class.

## **38.1 Context validation errors**

`RedisContext` defines:

```txt
TypeError:
RedisContext.run(context, fn) requires a function.
```

and:

```txt
TypeError:
RedisContext.bind(fn) requires a function.
```

## **38.2 Conversion and getter failures**

The following can propagate synchronously:

* Context property getters.
* Payload property getters.
* Label property getters.
* Custom string conversions.
* Proxy traps.
* Formatter snapshot getters.
* Health client methods.

## **38.3 No sanitization fallback**

When redaction, conversion, or payload construction throws, the observability classes do not automatically replace the value with a safe placeholder.

## **38.4 Direct formatter input can fail**

Malformed collections or histogram shapes can throw native JavaScript errors.

No safe-output fallback is provided.

## **38.5 Health methods propagate delegated errors**

If an existing client method such as:

```txt
connection.health()
connection.snapshot()
connection.endpoint()
client.capabilities()
pendingQueue.tombstoneStats()
```

throws, the health method propagates that exception.

---

# **39. Runtime and Process Isolation**

The current package uses ESM and declares:

```txt
Node.js >= 20.0.0
```

The observability modules directly use:

```txt
node:async_hooks
node:perf_hooks
```

## **39.1 Process-local does not mean secret**

State is not automatically shared across processes, but it remains readable by code with access to the same process and component references.

## **39.2 Worker and process propagation is not automatic**

Async context, metrics, and flight history are not transferred automatically to:

```txt
worker threads
child processes
cluster workers
other hosts
```

Explicit transfer can expose those values externally.

## **39.3 No browser security claim**

The current implementation is Node-oriented.

No browser sandbox or browser privacy guarantee is established.

---

# **40. Not-Implemented Security Matrix**

| Capability                         | Status                                       |
| ---------------------------------- | -------------------------------------------- |
| General secret detection           | ❌ Not implemented                            |
| PII classification                 | ❌ Not implemented                            |
| Automatic context redaction        | ❌ Not implemented                            |
| Automatic metric-label redaction   | ❌ Not implemented                            |
| Automatic flight-payload redaction | ❌ Not implemented                            |
| Automatic key hashing              | ❌ Not used by current integration            |
| Deep cloning                       | ❌ Not implemented for context or flight data |
| Deep freezing                      | ❌ Not implemented                            |
| Per-field allowlists               | ❌ Not implemented                            |
| Metric-label length limits         | ❌ Not implemented                            |
| Flight-payload byte limit          | ❌ Not implemented                            |
| Snapshot byte limit                | ❌ Not implemented                            |
| Prometheus output byte limit       | ❌ Not implemented                            |
| Tenant partitioning                | ❌ Not implemented                            |
| Tenant-aware access control        | ❌ Not implemented                            |
| HTTP authentication                | ❌ Not implemented                            |
| HTTP authorization                 | ❌ Not implemented                            |
| Metrics endpoint TLS               | ❌ Not implemented                            |
| Diagnostics endpoint               | ❌ Not implemented                            |
| Durable encrypted storage          | ❌ Not implemented                            |
| Tamper-evident audit history       | ❌ Not implemented                            |
| Secure memory erasure              | ❌ Not implemented                            |
| Export acknowledgement             | ❌ Not implemented                            |
| Export retry                       | ❌ Not implemented                            |
| Cross-process secure aggregation   | ❌ Not implemented                            |
| OpenTelemetry baggage security     | ❌ Not implemented                            |
| Compliance certification           | ❌ Not established                            |

---

# **41. Confirmed Security and Privacy Limitations**

| Limitation                                       | Consequence                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| Arbitrary context values                         | Secrets and large objects can enter async storage                         |
| Raw facade context                               | Context remains mutable and reference-based                               |
| Shallow `RedisContext` freeze                    | Nested data remains mutable                                               |
| `enter()` has no restore handle                  | Later work can inherit unintended context                                 |
| Bound callbacks retain context                   | Sensitive graphs can outlive the original scope                           |
| Payload `context` override                       | Caller payload can replace correlation context                            |
| Payload spread executes getters                  | Untrusted payload objects can throw or perform side effects               |
| Flight data retained by reference                | Records are not immutable archives                                        |
| Flight limit is count-only                       | One event can retain a large object graph                                 |
| Clear is not secure erase                        | External references remain valid                                          |
| Metric sanitization is lossy                     | Distinct names or keys can collide                                        |
| Labels are stringified                           | Sensitive values remain visible                                           |
| No label-length bound                            | Finite series count does not bound bytes                                  |
| Invalid `maxSeries` can remove the cap           | Nonnumeric truthy values can permit unlimited admissions                  |
| Direct internal Map access                       | Callers can bypass normalization and admission                            |
| Formatter trusts names and keys                  | Direct untrusted snapshots can produce malformed output                   |
| Limited label escaping                           | Escaping is not validation or redaction                                   |
| Prometheus output is plaintext                   | Application exposure must provide protection                              |
| Health exposes operational metadata              | Endpoint and workload details can be disclosed                            |
| Health is not an authentication probe            | Availability reports do not establish trust                               |
| Error redaction is AUTH-focused                  | Other embedded secrets can remain                                         |
| Command redaction is command-specific            | Unknown and complex commands may retain sensitive arguments               |
| `SETEX`/`PSETEX` positional limitation           | Normal payload arguments remain unredacted                                |
| No automatic key hashing                         | Keys remain visible when callers record them                              |
| Client event payloads can exceed flight payloads | Event listeners/dispatchers may receive argument previews                 |
| Dispatcher failures are swallowed                | External event delivery is not auditable or guaranteed                    |
| Shared instance state                            | No built-in tenant partitioning                                           |
| No network security layer                        | All endpoint protection is application-owned                              |
| No durable audit guarantee                       | Records can be overwritten, cleared, or mutated through nested references |

---

# **42. Security Summary**

The observability security model is:

```txt
trusted application input
        │
        ├─► context
        ├─► metric labels
        ├─► flight payloads
        ├─► direct snapshots
        └─► client-like health methods
        │
        ▼
in-process retention and transformation
        │
        ├─► selected normalization
        ├─► selected shallow freezing
        ├─► selected current-client redaction
        └─► count-based retention limits
        │
        ▼
application-readable objects and strings
        │
        └─► application owns every external exposure boundary
```

The central operational rules are:

1. Do not place secrets or unrestricted objects in async context.
2. Do not place raw identifiers, Redis keys, payloads, or error messages in metric labels.
3. Treat flight-recorder data as mutable-by-reference diagnostic state, not an audit record.
4. Do not rely on shallow freezing as an authorization or tamper-proofing mechanism.
5. Keep `maxSeries` finite and validated, while recognizing that it limits count rather than bytes.
6. Keep flight history payloads compact because `limit` controls only event count.
7. Treat Prometheus escaping as syntax handling, not confidentiality protection.
8. Protect application-owned metrics, diagnostics, health, and snapshot endpoints independently.
9. Treat current client redaction as selective command-specific behavior, not comprehensive sanitization.
10. Release snapshots, callbacks, timers, contexts, and component references according to the application’s data-retention policy.

Reply: “Begin Chapter 15” to continue.
