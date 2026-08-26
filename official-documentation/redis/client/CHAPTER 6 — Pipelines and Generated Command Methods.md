# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 6 — Pipelines and Generated Command Methods**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/commands/methods.js`, `src/redis/commands/metadata.js`, `src/redis/core/connection.js`, `src/redis/core/encoders.js`, `src/redis/core/parser.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/security/redaction.js`, `src/redis/utils/encoders.js`, `src/redis/config/options.js`, `src/redis/skins/ioredis/adapter.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` provides two pipeline forms:

1. A direct array API that accepts all command arrays immediately.
2. A stateful, fluent, non-thenable Proxy builder that records commands and later executes them through `exec()`.

Both forms eventually use the same internal pipeline path. The client validates every command and command-policy decision before transport admission, encodes the complete pipeline into one flattened `Buffer[]`, creates one `CommandTicket` per command, places all tickets in one `CommandEnvelope`, and submits that envelope to the main `RedisConnection`.

The module also installs a generated command surface once at module evaluation time. The current installer contributes 180 runtime methods to `RawNodeRedis.prototype`: 170 simple command forwarders, six specialized command shapers, and four async scan iterators.

---

# **2. What Problems Do Pipelines and Generated Methods Solve?**

## **2.1 Challenge 1 — Repeated raw command arrays are verbose**

Without generated methods, ordinary commands require:

```js
await redis.sendCommand(['GET', 'account:42']);
await redis.sendCommand(['HGET', 'account:42', 'email']);
await redis.sendCommand(['TTL', 'account:42']);
```

The generated runtime API provides equivalent convenience calls:

```js
await redis.get('account:42');
await redis.hget('account:42', 'email');
await redis.ttl('account:42');
```

The methods still converge on `sendCommand()`. They do not create a separate transport or reply-correlation system.

## **2.2 Challenge 2 — Sending commands one by one creates separate admission units**

A pipeline collects multiple commands into one transport envelope.

```js
const results = await redis.pipeline([
  ['SET', 'account:42:status', 'active'],
  ['GET', 'account:42:status'],
  ['TTL', 'account:42:status'],
]);
```

The client:

* Validates all commands before admission.
* Encodes all commands before admission.
* Creates one ticket for every expected reply.
* Commits all tickets together when the envelope reaches the socket-writing stage.
* Preserves command and result order.

## **2.3 Challenge 3 — Fluent composition should not accidentally execute through `await`**

The builder deliberately reports:

```js
builder.then === undefined
```

This prevents Promise assimilation.

```js
const pipeline = redis.pipeline();

const samePipeline = await pipeline;

console.log(samePipeline === pipeline); // true
```

Only `exec()` submits the captured commands.

## **2.4 Challenge 4 — Redis command coverage should not require hand-written wrappers**

`installCommandMethods(RawNodeRedis)` installs a source-defined manifest of command methods once.

The generated methods are ordinary prototype functions after installation. Direct generated command calls do not use a per-call Proxy.

## **2.5 Challenge 5 — Scan-family commands need iterative cursor management**

The generated surface includes async iterators for:

* `SCAN`
* `SSCAN`
* `HSCAN`
* `ZSCAN`

They repeatedly issue cursor-based commands and yield individual values or field/value pairs.

---

# **3. Public-Surface Classification**

| Surface                             | Classification                     | Purpose                                                        | Return                 |
| ----------------------------------- | ---------------------------------- | -------------------------------------------------------------- | ---------------------- |
| `pipeline(commands, options)`       | Public instance API                | Execute an array of command arrays                             | Promise                |
| `pipeline()`                        | Public instance API                | Create a fluent pipeline builder                               | Public-by-return Proxy |
| Pipeline builder                    | Public-by-return API               | Capture, inspect, clear, and execute commands                  | Chainable Proxy        |
| Generated simple methods            | Generated runtime API              | Convert a method name and arguments into a Redis command array | Command Promise        |
| `set()`, `hset()`, `get()`, `del()` | Generated runtime API              | Specialized command shaping                                    | Command Promise        |
| `call()`                            | Generated runtime API              | Execute a command name with positional arguments               | Command Promise        |
| `commandRaw()`                      | Generated runtime API              | Execute an existing command array with dispatch options        | Command Promise        |
| Scan iterators                      | Generated runtime API              | Repeatedly execute scan-family commands                        | Async iterator         |
| `installCommandMethods()`           | Internal integration module export | Installs generated methods on a target class                   | Target class           |
| `_executePipeline()`                | 🔒 Internal machinery              | Shared direct/builder pipeline executor                        | Promise                |

The generated methods are reachable through the package-public `RawNodeRedis` class. They are also inherited by the package’s standalone `IoRedisAdapter`, which adds no duplicate command implementation.

---

# **4. Pipeline Modes**

## **4.1 Signature**

```js
pipeline(commands = undefined, options = {})
```

The return type depends entirely on whether `commands` is an array.

| First argument            | Behavior                                                   | Return                 |
| ------------------------- | ---------------------------------------------------------- | ---------------------- |
| Array                     | Execute direct pipeline mode                               | Promise                |
| `undefined`               | Create builder                                             | Pipeline builder Proxy |
| Any other non-array value | Create builder; first value is not used as builder options | Pipeline builder Proxy |

## **4.2 Direct mode**

```js
const results = await redis.pipeline([
  ['SET', 'a', '1'],
  ['GET', 'a'],
]);
```

## **4.3 Builder mode**

```js
const pipeline = redis.pipeline();

pipeline
  .set('a', '1')
  .get('a');

const results = await pipeline.exec();
```

## **4.4 Builder options**

The first non-array argument is not interpreted as the builder’s options object.

This does **not** configure detailed mode:

```js
const pipeline = redis.pipeline({
  detailed: true,
});
```

Use one of these forms:

```js
const pipeline = redis.pipeline(undefined, {
  detailed: true,
});

const detailed = await pipeline
  .set('a', '1')
  .get('a')
  .exec();
```

Or pass options to `exec()`:

```js
const pipeline = redis.pipeline();

pipeline.set('a', '1').get('a');

const detailed = await pipeline.exec({
  detailed: true,
});
```

Options supplied to `exec()` override the builder’s base options.

---

# **5. Direct Pipeline API**

## **5.1 Signature**

```js
pipeline(
  commands,
  options = {},
): Promise<unknown[] | {
  results: unknown[],
  commands: unknown[][],
  count: number,
}>
```

## **5.2 Parameters**

| Parameter  | Expected form                     |            Required | Meaning                                                 |
| ---------- | --------------------------------- | ------------------: | ------------------------------------------------------- |
| `commands` | Array of non-empty command arrays | Yes for direct mode | Commands to validate, encode, and submit                |
| `options`  | Object                            |                  No | Pipeline-wide timeout, abort, and result-shape controls |

## **5.3 Pipeline options**

| Option      | Type                             |                            Computed default | Meaning                                       |
| ----------- | -------------------------------- | ------------------------------------------: | --------------------------------------------- |
| `timeoutMs` | Number or number-coercible value | `this.options.timeouts.defaultMs`, then `0` | Applied separately to every command ticket    |
| `signal`    | `AbortSignal`-compatible object  |                                 `undefined` | Shared by every pipeline command ticket       |
| `detailed`  | Any truthy/falsy value           |                                     `false` | Returns a detailed success object when truthy |

Current normalized timeout profile defaults are:

| Profile      | Default pipeline command timeout |
| ------------ | -------------------------------: |
| `compat`     |                   `0` — disabled |
| `enterprise` |                         `5000ms` |

A per-pipeline value of `0` disables the ticket timers.

## **5.4 Return shape**

The ordinary success result is an array:

```js
[
  firstCommandReply,
  secondCommandReply,
  thirdCommandReply,
]
```

The array order matches the input command order.

Detailed mode returns:

```js
{
  results: [
    firstCommandReply,
    secondCommandReply,
  ],
  commands: [
    ['SET', 'a', '[redacted]'],
    ['GET', 'a'],
  ],
  count: 2,
}
```

The exact redacted preview depends on the current command-redaction rules.

## **5.5 Empty pipeline**

An empty pipeline performs no encoding, creates no tickets, and submits no envelope.

```js
await redis.pipeline([]);
// []
```

Detailed mode returns:

```js
await redis.pipeline([], {
  detailed: true,
});

// {
//   results: [],
//   commands: [],
//   count: 0,
// }
```

An empty pipeline does not increment the non-empty pipeline counters.

---

# **6. Pipeline Validation and Admission Flow**

The complete direct pipeline path is:

```txt
pipeline(commandArrays, options)
             │
             ▼
Verify commands is an array
             │
             ▼
For every command:
  require a non-empty command array
  evaluate command policy
  calculate command metadata
             │
             ▼
encodePipeline(commands)
             │
             ├─► encode every command
             └─► flatten all Buffer[] parts
             │
             ▼
Create one CommandTicket per command
             │
             ├─► same timeoutMs
             └─► same AbortSignal
             │
             ▼
Create one CommandEnvelope
  atomic = true
  tickets = all pipeline tickets
             │
             ▼
RedisConnection.submit(envelope)
       ┌─────┴────────┐
       │              │
       ▼              ▼
queued offline     admitted online
       │              │
       └──────┬───────┘
              ▼
Envelope commits before first write
              │
              ├─► all tickets marked committed
              └─► pushMany(tickets) into pendingQueue
              │
              ▼
Flattened command parts written in order
              │
              ▼
Normal Redis replies consume tickets in order
              │
              ▼
Promise.all(ticket promises)
              │
       ┌──────┴──────┐
       │             │
       ▼             ▼
all resolve      first rejection
       │             │
       ▼             ▼
results array    pipeline rejects
```

---

# **7. All Commands Are Checked Before Admission**

The client first loops through the entire command list.

For every command it calls:

```js
assertCommandArray(command);
assertCommandAllowed(
  command,
  this.options.commandPolicy || {},
);
```

Consequences:

* An empty command array rejects the whole pipeline.
* A non-array pipeline item rejects the whole pipeline.
* A command denied by policy rejects the whole pipeline.
* No pipeline command is encoded or submitted when policy validation fails.
* A dangerous command appearing later in the list prevents earlier commands from being sent.

### **Example: one invalid item prevents all admission**

```js
try {
  await redis.pipeline([
    ['SET', 'pipeline:a', '1'],
    [],
    ['SET', 'pipeline:b', '2'],
  ]);
} catch (error) {
  console.error(error.code);
  // REDIS_COMMAND_INVALID
}
```

Neither `SET` command is admitted by this pipeline call.

---

# **8. Pipeline Encoding**

The client imports `encodePipeline()` through:

```txt
src/redis/utils/encoders.js
```

That file is a compatibility re-export. The canonical implementation is:

```txt
src/redis/core/encoders.js
```

## **8.1 Output model**

`encodePipeline(commands)`:

1. Encodes each command with `encodeCommandParts()`.
2. Stores the per-command part arrays.
3. Allocates one flattened `Buffer[]`.
4. Copies Buffer references into that flattened array.
5. Returns the flattened part list.

It does not concatenate the whole pipeline into one large Buffer.

```txt
command 0 Buffer[]
command 1 Buffer[]
command 2 Buffer[]
          │
          ▼
one flattened Buffer[]
```

## **8.2 Encoding is all-or-nothing before admission**

The full pipeline is encoded before:

* Command tickets are created.
* The envelope is created.
* The main connection sees the pipeline.
* Any command enters an offline queue.
* Any command receives a pending reply position.

If any argument is unencodable, no part of the pipeline is submitted.

## **8.3 Current encoder limits**

The canonical encoder currently defaults to:

| Limit                                        |     Default |
| -------------------------------------------- | ----------: |
| Maximum pipeline commands                    | `1,000,000` |
| Maximum arguments per individual command     | `1,000,000` |
| Maximum individual bulk argument             |   `512 MiB` |
| Maximum encoded bytes per individual command |     `1 GiB` |

These limits do not establish that a pipeline near those bounds is operationally appropriate. Encoding, ticket creation, Promise creation, and queue ownership all consume memory.

## **8.4 Buffer ownership**

String and numeric arguments are converted to new Buffers during encoding.

Existing Buffers, ArrayBuffers, and typed-array views can remain referenced by the encoded parts.

Do not mutate binary arguments while the pipeline can still be queued or written.

```js
const value = Buffer.from('original');

const pending = redis.pipeline([
  ['SET', 'binary:key', value],
]);

// Do not modify `value` until `pending` settles.
await pending;
```

---

# **9. One Ticket Per Command**

Every command receives an independent `CommandTicket`.

For:

```js
await redis.pipeline([
  ['SET', 'a', '1'],
  ['GET', 'a'],
  ['TTL', 'a'],
]);
```

the client creates:

```txt
ticket 0 ─► SET reply
ticket 1 ─► GET reply
ticket 2 ─► TTL reply
```

Each ticket owns:

* Its own Promise.
* Its command name.
* Its command metadata.
* Its timeout state.
* Its caller settlement.
* Its wire settlement.
* Its reply position.

The pipeline-level Promise is built from:

```js
Promise.all(
  tickets.map((ticket) => ticket.promise)
)
```

---

# **10. Transport-Level Atomic Admission**

The pipeline’s encoded parts and tickets are placed inside one `CommandEnvelope` with:

```js
atomic: true
```

## **10.1 What is guaranteed by the current transport path**

The current connection treats the pipeline as one write-batch entry.

* The envelope is admitted as one unit.
* All tickets commit together before the envelope’s first socket write.
* `pendingQueue.pushMany(tickets)` preserves pipeline command order.
* The connection processes the current envelope’s parts before advancing to the next envelope.
* Commands from another envelope are not inserted into the middle of this pipeline’s flattened part sequence.

## **10.2 What this does not mean**

> **Pipeline transport admission is not Redis transaction atomicity.**

A pipeline does not automatically send:

```txt
MULTI
...
EXEC
```

It does not provide:

* Rollback.
* Optimistic locking.
* `WATCH`.
* All-or-nothing Redis execution.
* Isolation from other Redis clients.
* Automatic cancellation after one command error.
* A guarantee that every command was written if the socket fails mid-envelope.

⚠️ **External Redis behavior:** Redis normally processes a pipeline’s commands in sequence and normally continues processing later commands after an earlier command returns an error.

## **10.3 Conservative write classification**

When the envelope’s first part begins writing, `CommandEnvelope.markWriteStarted()` marks every pipeline ticket as potentially written.

This is conservative. A later command in the flattened pipeline may not yet have reached its own bytes, but the client classifies the whole committed envelope’s ticket set as ambiguous after a mid-write connection failure.

When every part has been handed to `socket.write()`, all pipeline tickets transition to:

```txt
written_reply_missing
```

---

# **11. Offline Pipeline Admission**

When the main connection is not ready and offline admission is enabled, the entire pipeline envelope is retained in the connection’s offline queue.

At this stage:

```txt
pipeline envelope: queued offline
pipeline tickets:  queued_offline
pendingQueue:      unchanged
```

The pipeline tickets do not enter the wire-reply FIFO until the envelope later commits.

The offline queue evaluates the pipeline as one envelope for:

* Queue count.
* Encoded-byte accounting.
* Overflow policy.
* Dropping or rejection.

A pipeline can therefore consume one offline-envelope slot while representing many command tickets and a large encoded byte count.

---

# **12. Result Ordering and Reply Types**

## **12.1 Result order**

Successful results preserve input order.

```js
const results = await redis.pipeline([
  ['ECHO', 'first'],
  ['ECHO', 'second'],
  ['ECHO', 'third'],
]);

// results[0] belongs to the first command.
// results[1] belongs to the second command.
// results[2] belongs to the third command.
```

## **12.2 Default reply types**

Pipeline results are not command-specifically normalized by `client.js`.

Under current parser defaults:

| Redis reply kind          | Default pipeline value  |
| ------------------------- | ----------------------- |
| Simple string             | JavaScript string       |
| Bulk string               | `Buffer`                |
| Integer within safe range | Number                  |
| Null                      | `null`                  |
| Array                     | Array of parsed values  |
| RESP3 map                 | `Map` by default        |
| RESP3 set                 | `Set` by default        |
| Error reply               | Rejected ticket Promise |

### **Example: Buffer-aware result handling**

```js
const [setReply, getReply] = await redis.pipeline([
  ['SET', 'pipeline:name', 'Ada'],
  ['GET', 'pipeline:name'],
]);

console.log(setReply); // ordinarily "OK"

const name = getReply === null
  ? null
  : Buffer.isBuffer(getReply)
    ? getReply.toString('utf8')
    : String(getReply);

console.log(name);
```

⚠️ **External Redis behavior:** the exact reply for each command depends on Redis, the command arguments, server version, and server state.

---

# **13. Detailed Pipeline Results**

Set `detailed` to a truthy value to receive:

```js
{
  results,
  commands,
  count,
}
```

| Field      | Shape                   | Meaning                               |
| ---------- | ----------------------- | ------------------------------------- |
| `results`  | Array                   | Parsed Redis replies in command order |
| `commands` | Array of command arrays | Redacted command previews             |
| `count`    | Number                  | Pipeline command count                |

## **13.1 Detailed commands are redacted**

The detailed result calls `redactedCommandPreview()` for every command regardless of whether observability event redaction was disabled.

This differs from the builder’s `commands()` inspection method, which returns unredacted shallow copies.

```js
const detailed = await redis.pipeline([
  ['SET', 'credential:marker', 'sensitive-value'],
  ['GET', 'credential:marker'],
], {
  detailed: true,
});

console.log(detailed.count);   // 2
console.log(detailed.results); // parsed replies
console.log(detailed.commands); // redacted previews
```

## **13.2 Detailed mode is success-only**

Detailed mode does not convert command errors into result entries.

If any ticket rejects:

* The pipeline Promise rejects.
* No detailed object is returned.
* Successful replies from other commands are not returned through that rejected Promise.

---

# **14. Pipeline Error Semantics**

A pipeline uses `Promise.all()`, not an array of per-command result/error tuples.

## **14.1 First rejected ticket rejects the pipeline Promise**

Possible rejection causes include:

* Invalid command shape.
* Command-policy denial.
* Encoding failure.
* Offline-queue rejection.
* Closed connection.
* Timeout.
* Abort.
* Redis error reply.
* Disconnect.
* Write or parser failure.

## **14.2 Other commands are not canceled**

When one ticket rejects after the envelope was committed:

* The pipeline-level Promise rejects.
* Other commands can still be written or already written.
* Other Redis replies still consume their tickets.
* Later commands can still mutate Redis.
* No rollback is attempted.

### **Example: Redis error rejects the whole pipeline**

```js
try {
  await redis.pipeline([
    ['SET', 'counter', 'not-a-number'],
    ['INCR', 'counter'],
    ['SET', 'after-error', 'still-sent'],
  ]);
} catch (error) {
  console.error({
    code: error.code,
    command: error.command,
    delivery: error.delivery,
  });
}
```

⚠️ **External Redis behavior:** Redis controls the command error and whether subsequent commands execute. A normal Redis pipeline does not imply rollback.

## **14.3 No partial success result**

The current pipeline API does not expose an ioredis-style result such as:

```js
[
  [null, result],
  [error, null],
]
```

It also does not expose a built-in `allSettled` pipeline mode.

---

# **15. Pipeline Timeout and Abort Behavior**

## **15.1 Shared controls, independent tickets**

The same `timeoutMs` and `signal` are configured on every ticket.

Each ticket still has an independent Promise and timeout state.

```js
await redis.pipeline(commands, {
  timeoutMs: 2_000,
  signal: controller.signal,
});
```

## **15.2 Exact timeout messages**

Each timed-out ticket uses:

```txt
Redis pipeline command timed out after <timeoutMs>ms.
```

with code:

```txt
REDIS_COMMAND_TIMEOUT
```

## **15.3 Exact abort message**

Each aborted ticket uses:

```txt
Redis pipeline command aborted.
```

with code:

```txt
REDIS_COMMAND_ABORTED
```

## **15.4 Timeout scope**

The timeout begins before connection submission and includes:

* Offline-queue delay.
* Online-batch delay.
* Socket backpressure.
* Socket writing.
* Redis execution.
* Reply transit and parsing.

## **15.5 Pre-commit cancellation**

A pipeline envelope is considered abandoned only when **every** ticket was canceled before commitment.

```txt
all tickets abandoned before commit
              │
              ▼
pipeline envelope expires
              │
              ▼
no pipeline bytes are written
```

If only some tickets are canceled before commitment, the envelope can still commit because at least one ticket remains active.

In that case:

* The complete encoded pipeline can still be written.
* Canceled tickets enter the pending FIFO when the envelope commits.
* Their eventual replies must still be consumed.

## **15.6 Post-commit cancellation**

After commitment:

* Timeout or abort rejects the affected caller.
* The corresponding ticket remains as a reply-position tombstone.
* The eventual reply is consumed but not returned.
* Later tickets remain aligned.

## **15.7 Pipeline-level rejection timing**

Because the return value is `Promise.all()`:

* The pipeline Promise rejects when the first ticket Promise rejects.
* Other ticket lifecycles continue.
* The rejection does not prove that later commands were canceled or skipped.

## **15.8 Event difference from direct commands**

Current pipeline ticket hooks update timeout and abort metrics, but they do not emit the direct-command events:

```txt
command:timeout
command:abort
```

They also do not immediately invoke the direct command’s tombstone-pressure scheduling hook.

Tombstone pressure can still be recalculated when later replies are consumed or another path triggers a pressure check.

---

# **16. Blocking Commands Inside Pipelines**

The direct `sendCommand()` path can automatically route a command classified as blocking through the `blocking` role pool.

The pipeline path does not perform that routing.

Although pipeline commands receive command metadata, `_executePipeline()` does not branch on:

```js
metadata.blocking
```

Therefore a pipeline containing:

```txt
BLPOP
BRPOP
XREAD ... BLOCK ...
XREADGROUP ... BLOCK ...
WAIT
WAITAOF
MONITOR
```

remains on the pipeline client’s main connection.

> **Operational consequence**
>
> A blocking pipeline command can delay the replies to later commands on the same pipeline connection. Use a dedicated role client or direct blocking-command API when connection isolation is required.

---

# **17. Pipeline Builder**

## **17.1 Construction**

```js
const pipeline = redis.pipeline();
```

The returned object is a Proxy around a builder with private command state:

```js
{
  cmds: [],
}
```

## **17.2 Public-by-return surface**

| Member         | Signature                | Return             | Behavior                             |
| -------------- | ------------------------ | ------------------ | ------------------------------------ |
| `add()`        | `add(commandArray)`      | Same builder Proxy | Appends a command value              |
| `raw()`        | `raw(commandArray)`      | Same builder Proxy | Appends a command value              |
| `clear()`      | `clear()`                | Same builder Proxy | Removes all captured commands        |
| `length()`     | `length()`               | Number             | Returns current command count        |
| `commands()`   | `commands()`             | Array              | Returns shallow command-array copies |
| `exec()`       | `exec(execOptions = {})` | Promise            | Executes captured commands           |
| Dynamic method | `<name>(...args)`        | Same builder Proxy | Appends `[NAME, ...args]`            |

## **17.3 `add()` and `raw()`**

The two methods currently have the same implementation.

```js
const pipeline = redis.pipeline();

pipeline
  .add(['SET', 'a', '1'])
  .raw(['GET', 'a']);
```

They:

* Append the supplied value without immediate validation.
* Do not clone the command array.
* Return the same Proxy.

Validation occurs during `exec()`.

The expected value is a non-empty command array.

## **17.4 `clear()`**

```js
pipeline
  .set('a', '1')
  .get('a');

console.log(pipeline.length()); // 2

pipeline.clear();

console.log(pipeline.length()); // 0
```

`clear()` is synchronous and chainable.

## **17.5 `length()`**

`length` is a method, not a numeric property:

```js
pipeline.length();
```

## **17.6 `commands()`**

`commands()` returns one-level copies:

```js
const pipeline = redis.pipeline()
  .set('a', '1')
  .get('a');

const queued = pipeline.commands();

// [
//   ['SET', 'a', '1'],
//   ['GET', 'a'],
// ]
```

The outer result and each command array are new arrays.

Values inside the arrays are not deeply cloned:

* Buffers remain shared references.
* Objects remain shared references.
* Nested arrays remain shared references.

`commands()` does not redact values.

Do not log its result when commands can contain credentials or sensitive payloads.

## **17.7 `exec()`**

```js
const results = await pipeline.exec({
  timeoutMs: 2_000,
  detailed: false,
});
```

`exec()`:

1. Merges builder base options with execution options.
2. Executes the current command array through the shared pipeline path.
3. Clears the builder state in `finally`.
4. Clears it on both resolution and rejection.

Execution options take precedence:

```js
{
  ...builderOptions,
  ...execOptions,
}
```

## **17.8 Automatic clearing**

```js
const pipeline = redis.pipeline();

pipeline.set('a', '1');

try {
  await pipeline.exec();
} finally {
  console.log(pipeline.length()); // 0
}
```

The state is cleared even when:

* Policy validation fails.
* Encoding fails.
* Admission fails.
* A Redis error rejects the pipeline.
* A ticket times out.
* The signal aborts.

---

# **18. Dynamic Command Capture**

For any non-symbol property that is not already a builder member, the Proxy returns a capture function.

```js
pipeline.get('a');
```

records:

```js
['GET', 'a']
```

The command name is calculated with:

```js
String(propertyName).toUpperCase()
```

## **18.1 Example**

```js
const pipeline = redis.pipeline();

pipeline
  .set('a', '1')
  .get('a')
  .ttl('a');

const results = await pipeline.exec();
```

## **18.2 Unknown properties become command names**

The builder does not compare dynamic property names against the generated command manifest.

A typo is captured as a Redis command:

```js
pipeline.gett('a');
```

records:

```js
['GETT', 'a']
```

⚠️ **External Redis behavior:** Redis normally returns an unknown-command error if it does not recognize the command name.

## **18.3 Reserved and inherited properties**

The following do not become dynamic Redis commands:

* `add`
* `raw`
* `clear`
* `length`
* `commands`
* `exec`
* `then`
* Properties found through the builder object’s prototype chain
* Symbol properties

Use `add()` or `raw()` when property access collides with a builder or object property.

---

# **19. The Builder Is Deliberately Non-Thenable**

The Proxy handles:

```js
pipeline.then
```

by returning:

```js
undefined
```

This prevents Promise machinery from treating the builder as a thenable.

```js
const pipeline = redis.pipeline();

const resolved = await pipeline;

console.log(resolved === pipeline); // true
```

`await pipeline` does not execute the pipeline.

Only:

```js
await pipeline.exec();
```

submits commands.

---

# **20. Builder Concurrency and Mutation**

The builder retains one shared mutable `state.cmds` array.

`exec()` passes that same array into the internal executor and clears it only when the returned Promise settles.

Do not:

* Add more commands while an `exec()` is in progress.
* Invoke overlapping `exec()` calls on the same builder.
* Mutate command arrays after capture.
* Reuse a binary argument and modify it before settlement.

Commands added during a pending execution can be cleared by that execution’s `finally` handler, even though they were not part of the already encoded pipeline.

Use a separate builder for concurrent pipelines.

```js
const first = redis.pipeline();
const second = redis.pipeline();

first.set('a', '1');
second.set('b', '2');

await Promise.all([
  first.exec(),
  second.exec(),
]);
```

---

# **21. Builder Commands Are Generic, Not Specialized**

> **Critical distinction**
>
> Dynamic pipeline builder methods do not call the generated client methods of the same name.

For example:

```js
redis.set('a', '1', {
  px: 5_000,
  nx: true,
});
```

uses the specialized generated `set()` shaper.

By contrast:

```js
redis.pipeline()
  .set('a', '1', {
    px: 5_000,
    nx: true,
  });
```

captures:

```js
[
  'SET',
  'a',
  '1',
  { px: 5_000, nx: true },
]
```

The plain object is not converted to `PX 5000 NX` by the builder.

Under the current encoder’s compatibility coercion, that object is converted through `String(value)` rather than structured SET-option logic.

## **21.1 Correct structured SET syntax in a builder**

```js
const results = await redis.pipeline()
  .set('a', '1', 'PX', 5_000, 'NX')
  .get('a')
  .exec();
```

## **21.2 Correct HSET syntax in a builder**

The direct generated client method supports:

```js
await redis.hset('profile', {
  name: 'Ada',
  role: 'architect',
});
```

The builder does not perform that object flattening.

Use flat field/value arguments:

```js
await redis.pipeline()
  .hset(
    'profile',
    'name', 'Ada',
    'role', 'architect',
  )
  .hget('profile', 'role')
  .exec();
```

Or use `add()`:

```js
await redis.pipeline()
  .add([
    'HSET',
    'profile',
    'name', 'Ada',
    'role', 'architect',
  ])
  .exec();
```

## **21.3 DEL array flattening difference**

Direct generated `del()` flattens key arrays one level:

```js
await redis.del(['a', 'b']);
```

The dynamic builder does not.

Use:

```js
await redis.pipeline()
  .del('a', 'b')
  .exec();
```

not:

```js
redis.pipeline().del(['a', 'b']);
```

---

# **22. Generated Command Method Installation**

At the end of `client.js`, after the class definition:

```js
installCommandMethods(RawNodeRedis);
```

runs once during module evaluation.

## **22.1 Installation model**

The installer uses:

```js
Object.defineProperty(
  Target.prototype,
  name,
  {
    configurable: true,
    writable: true,
    value,
  },
);
```

Generated methods are therefore:

* Prototype methods.
* Writable.
* Configurable.
* Non-enumerable by default.
* Shared by all class instances.
* Installed once rather than recreated per instance.

## **22.2 Existing prototype members are preserved**

Before installing a method:

```js
if (name in Target.prototype) return;
```

The installer does not overwrite an existing or inherited member with the same name.

The current `RawNodeRedis` class has no collisions with the current generated method set, so the complete current installer set is added.

## **22.3 Current generated surface size**

| Category                    |     Count |
| --------------------------- | --------: |
| Simple command forwarders   |     `170` |
| Specialized command methods |       `6` |
| Async scan iterators        |       `4` |
| **Total**                   | **`180`** |

## **22.4 Adapter inheritance**

The standalone compatibility adapter is:

```js
class IoRedisAdapter extends RawNodeRedis {}
```

It inherits these installed prototype methods. It does not create a separate generated-method implementation.

---

# **23. Simple Generated Method Contract**

Each of the 170 simple methods is equivalent to:

```js
function generatedMethod(...args) {
  return this.sendCommand([
    UPPERCASE_COMMAND_NAME,
    ...args,
  ]);
}
```

## **23.1 Return value**

Every simple generated method returns the Promise from `sendCommand()`.

It therefore inherits:

* Command policy.
* Encoding.
* Main or blocking-role routing.
* Offline queue admission.
* Command ticket timeout defaults.
* Pending-reply correlation.
* Redis error rejection.
* Disconnect ambiguity semantics.
* Reply Buffer/string behavior.

## **23.2 Argument behavior**

Simple methods:

* Perform no command-specific arity validation.
* Perform no Redis-version validation.
* Forward every JavaScript argument as a Redis command argument.
* Do not reserve a final object for command-dispatch options.

For example:

```js
await redis.hget('profile', 'name', {
  timeoutMs: 1_000,
});
```

does not use the object as dispatch options. It sends the object as another Redis argument, subject to encoder coercion.

Use `commandRaw()` or `sendCommand()` when dispatch options are needed.

## **23.3 Command naming**

Most names are simply uppercased:

```txt
getrange  ─► GETRANGE
xreadgroup ─► XREADGROUP
geosearchstore ─► GEOSEARCHSTORE
```

Two method names use the `_ro` suffix:

```txt
bitfield_ro ─► BITFIELD_RO
sort_ro     ─► SORT_RO
```

## **23.4 Method presence is not server capability detection**

The installer creates methods from a static source manifest.

It does not:

* Query the Redis server.
* Detect Redis version.
* Verify command permissions.
* Verify module availability.
* Verify whether a command is enabled.

⚠️ **External Redis behavior:** unsupported or unauthorized commands normally return Redis error replies.

---

# **24. Generated Method Inventory**

## **24.1 Server and introspection — 7 methods**

```txt
ping
echo
info
time
dbsize
command
role
```

> **Naming distinction**
>
> `command()` sends the Redis `COMMAND` command.
> `commandRaw()` sends an arbitrary command array with client dispatch options.

## **24.2 Strings, keys, and expiration — 30 simple methods**

```txt
append
decr
decrby
exists
expire
expireat
getdel
getex
getrange
getset
incr
incrby
incrbyfloat
mget
mset
msetnx
persist
pexpire
pexpireat
pexpiretime
psetex
pttl
setex
setnx
strlen
touch
ttl
expiretime
type
unlink
```

Specialized `get()`, `set()`, and `del()` are documented separately.

## **24.3 Hashes — 13 simple methods**

```txt
hdel
hexists
hget
hgetall
hincrby
hincrbyfloat
hkeys
hlen
hmget
hrandfield
hscan
hstrlen
hvals
```

Specialized `hset()` is documented separately.

## **24.4 Lists — 22 methods**

```txt
lindex
linsert
llen
lmove
lmpop
lpop
lpos
lpush
lpushx
lrange
lrem
lset
ltrim
rpop
rpoplpush
rpush
rpushx
blmpop
blpop
brpop
brpoplpush
blmove
```

## **24.5 Sets — 17 methods**

```txt
sadd
scard
sdiff
sdiffstore
sinter
sintercard
sinterstore
sismember
smembers
smismember
smove
spop
srandmember
srem
sscan
sunion
sunionstore
```

## **24.6 Sorted sets — 35 methods**

```txt
zadd
zcard
zcount
zdiff
zdiffstore
zincrby
zinter
zintercard
zinterstore
zlexcount
zmpop
zmscore
zpopmax
zpopmin
zrandmember
zrange
zrangebylex
zrangebyscore
zrangestore
zrank
zrem
zremrangebylex
zremrangebyrank
zremrangebyscore
zrevrange
zrevrangebylex
zrevrangebyscore
zrevrank
zscan
zscore
zunion
zunionstore
bzmpop
bzpopmax
bzpopmin
```

## **24.7 Redis Streams — 14 methods**

```txt
xack
xadd
xautoclaim
xclaim
xdel
xgroup
xinfo
xlen
xpending
xrange
xread
xreadgroup
xrevrange
xtrim
```

These are raw command-shaped conveniences. Higher-level Stream behavior belongs to the client’s `streams` and `enterpriseStreams` manager integrations.

## **24.8 Geospatial commands — 8 methods**

```txt
geoadd
geodist
geohash
geopos
georadius
georadiusbymember
geosearch
geosearchstore
```

## **24.9 Bits, HyperLogLog, keyspace, sorting, and waits — 24 methods**

```txt
getbit
setbit
bitcount
bitfield
bitfield_ro
bitop
bitpos
pfadd
pfcount
pfmerge
scan
randomkey
keys
rename
renamenx
copy
restore
dump
object
memory
sort
sort_ro
wait
waitaof
```

---

# **25. Specialized Generated Methods**

# **25.1 `set()`**

## **Signature**

```js
set(key, value, ...args): Promise<unknown>
```

The method sends:

```txt
SET <key> <value> [arguments...]
```

## **Raw-token form**

```js
await redis.set(
  'session:42',
  'active',
  'PX',
  30_000,
  'NX',
);
```

## **Structured-option form**

Structured conversion occurs only when there is exactly one trailing argument and it is a plain object.

```js
await redis.set(
  'session:42',
  'active',
  {
    px: 30_000,
    nx: true,
  },
);
```

## **Recognized structured fields**

| Property  | Generated Redis tokens | Inclusion rule                       |
| --------- | ---------------------- | ------------------------------------ |
| `ex`      | `EX <value>`           | Included when not `null`/`undefined` |
| `px`      | `PX <value>`           | Included when not `null`/`undefined` |
| `exat`    | `EXAT <value>`         | Included when not `null`/`undefined` |
| `pxat`    | `PXAT <value>`         | Included when not `null`/`undefined` |
| `nx`      | `NX`                   | Included when truthy                 |
| `xx`      | `XX`                   | Included when truthy                 |
| `keepttl` | `KEEPTTL`              | Included when truthy                 |
| `keepTtl` | `KEEPTTL`              | Alias; included when truthy          |
| `get`     | `GET`                  | Included when truthy                 |

The output order is:

```txt
EX
PX
EXAT
PXAT
NX
XX
KEEPTTL
GET
```

The method does not validate incompatible combinations.

⚠️ **External Redis behavior:** Redis determines whether a supplied combination is valid and what result it returns.

## **Dispatch-option limitation**

The object passed to `set()` represents Redis `SET` syntax, not command-ticket options.

To use a client timeout:

```js
await redis.commandRaw(
  ['SET', 'session:42', 'active', 'PX', 30_000],
  {
    timeoutMs: 2_000,
  },
);
```

---

# **25.2 `hset()`**

## **Signature**

```js
hset(key, ...values): Promise<unknown>
```

## **Flat field/value form**

```js
await redis.hset(
  'profile:42',
  'name', 'Ada',
  'role', 'architect',
);
```

## **Plain-object form**

When exactly one value argument is a plain object:

```js
await redis.hset('profile:42', {
  name: 'Ada',
  role: 'architect',
});
```

the method sends the equivalent of:

```txt
HSET profile:42 name Ada role architect
```

Only own enumerable string-keyed properties returned by `Object.entries()` are used.

## **Map form**

```js
await redis.hset(
  'profile:42',
  new Map([
    ['name', 'Ada'],
    ['role', 'architect'],
  ]),
);
```

Map iteration order is retained.

## **No field-pair validation**

The client does not require an even number of flat values before sending.

⚠️ **External Redis behavior:** Redis determines whether the argument count is valid.

---

# **25.3 `get()`**

## **Signature**

```js
get(key): Promise<unknown>
```

The method sends:

```txt
GET <key>
```

Only the declared `key` parameter is included. Extra JavaScript arguments are ignored by this specialized wrapper.

Under the current parser defaults, a successful bulk value is normally a `Buffer`, and a missing value is normally `null`.

---

# **25.4 `del()`**

## **Signature**

```js
del(...keys): Promise<unknown>
```

`del()` flattens supplied key arrays by one level:

```js
await redis.del('a', 'b');

await redis.del([
  'a',
  'b',
]);
```

Both create:

```txt
DEL a b
```

Deeper nested arrays are not recursively flattened beyond JavaScript’s default one-level `flat()` behavior.

---

# **25.5 `call()`**

## **Signature**

```js
call(command, ...args): Promise<unknown>
```

`call()` sends:

```js
this.sendCommand([
  command,
  ...args,
]);
```

Example:

```js
const reply = await redis.call(
  'ECHO',
  'hello',
);
```

`call()` does not accept a separate dispatch-options object.

Use `commandRaw()` for timeout or abort controls.

---

# **25.6 `commandRaw()`**

## **Signature**

```js
commandRaw(args, options = {}): Promise<unknown>
```

`commandRaw()` directly delegates to:

```js
this.sendCommand(args, options);
```

It is the generated command surface’s option-aware raw-command method.

```js
const reply = await redis.commandRaw(
  ['GET', 'account:42'],
  {
    timeoutMs: 2_000,
    signal: controller.signal,
  },
);
```

This is distinct from:

```js
redis.command();
```

which sends the Redis `COMMAND` command.

---

# **26. Generated Scan Iterators**

The installer defines four lazy async iterators.

| Method                        | Redis command | Yield shape                  |
| ----------------------------- | ------------- | ---------------------------- |
| `scanIterator(options)`       | `SCAN`        | One key per iteration        |
| `sscanIterator(key, options)` | `SSCAN`       | One set member per iteration |
| `hscanIterator(key, options)` | `HSCAN`       | `[field, value]` pairs       |
| `zscanIterator(key, options)` | `ZSCAN`       | `[member, score]` pairs      |

## **26.1 Laziness**

Calling an iterator method does not immediately send a Redis command.

```js
const iterator = redis.scanIterator({
  match: 'account:*',
});
```

Commands begin when iteration begins:

```js
for await (const key of iterator) {
  console.log(key);
}
```

## **26.2 Iterator options**

| Option      | Meaning                                    |
| ----------- | ------------------------------------------ |
| `cursor`    | Initial cursor; defaults to `"0"`          |
| `match`     | Adds `MATCH <value>`                       |
| `count`     | Adds `COUNT <value>`                       |
| `type`      | Adds `TYPE <value>`                        |
| `timeoutMs` | Per-page command timeout                   |
| `signal`    | Shared iteration and per-page abort signal |

The helper’s `scanOptions()` function adds `TYPE` for any scan-family iterator when supplied.

⚠️ **External Redis behavior:** server support for `TYPE` depends on the specific scan command and Redis behavior.

## **26.3 Cursor conversion**

A cursor returned as a Buffer is decoded as UTF-8.

Other cursor values are converted with:

```js
String(value ?? '0')
```

Iteration ends when the converted cursor equals:

```txt
0
```

## **26.4 Yield conversion**

The iterators do not globally convert yielded Buffers to strings.

```js
for await (const key of redis.scanIterator()) {
  const text = Buffer.isBuffer(key)
    ? key.toString('utf8')
    : String(key);

  console.log(text);
}
```

`hscanIterator()` and `zscanIterator()` yield two-element arrays without converting either item.

```js
for await (const [field, value] of redis.hscanIterator('profile:42')) {
  // `field` and `value` can be Buffers under current parser defaults.
}
```

## **26.5 Abort behavior**

Before every page request, the iterator checks:

```js
options.signal?.aborted
```

If already aborted, it throws a native Error with:

```txt
Message: Redis scan iteration was aborted.
Code: REDIS_COMMAND_ABORTED
```

An abort during an in-flight page command is also passed to `sendCommand()` through the same signal.

Aborting iteration does not send a Redis cancellation command.

## **26.6 Per-page timeout**

`timeoutMs` applies independently to each cursor request.

It is not a total deadline for the entire iteration.

## **26.7 Unexpected reply shape**

If a scan reply is not an array with at least two items, the iterator ends without yielding more values.

It does not construct a scan-shape error in that case.

## **26.8 External scan behavior**

⚠️ **External Redis behavior:** scan-family iteration can return duplicates, and the keyspace can change while an iteration is in progress. The iterator does not deduplicate values or provide a snapshot.

---

# **27. Direct Generated Methods and Blocking Roles**

Because ordinary generated methods call `sendCommand()`, they participate in the client’s blocking-command classification.

When roles are enabled, calls such as:

```js
await redis.blpop('jobs', 5);
```

can automatically execute through the `blocking` role pool unless dedicated routing is disabled through a raw `sendCommand()` call.

The generated method itself has no parameter for:

```txt
dedicated
role
acquireTimeoutMs
```

Use the raw path when those controls are required:

```js
await redis.commandRaw(
  ['BLPOP', 'jobs', '5'],
  {
    dedicated: false,
    timeoutMs: 10_000,
  },
);
```

Generated `xread()` and `xreadgroup()` calls are classified as blocking only when their command arguments include `BLOCK`.

By contrast, pipeline commands do not receive automatic blocking-role routing.

---

# **28. Command Policy and Generated Methods**

All generated command methods that delegate to `sendCommand()` are evaluated by:

```js
assertCommandAllowed()
```

before encoding and admission.

This includes:

* Simple generated commands.
* Specialized `set()`, `hset()`, `get()`, and `del()`.
* `call()`.
* `commandRaw()`.
* Every scan iterator page request.

The pipeline path also evaluates policy for every captured command before encoding.

A generated method’s existence does not bypass:

* Dangerous-command policy.
* Command metadata.
* Client closed-state behavior on the normal `sendCommand()` path.
* Encoder validation.

---

# **29. Pipeline Events and Observability**

## **29.1 Public client events**

The pipeline executor does not emit dedicated public events named:

```txt
pipeline:start
pipeline:success
pipeline:error
pipeline:timeout
pipeline:abort
```

Pipeline activity can still produce general client events such as:

| Event                | When it can occur                                                     |
| -------------------- | --------------------------------------------------------------------- |
| `pending:empty`      | Final pipeline ticket is removed or pending tickets are bulk-rejected |
| `pending:underflow`  | A routed reply has no matching ticket                                 |
| `disconnect`         | Main connection is lost                                               |
| `tombstone:pressure` | Caller-settled wire positions exceed policy                           |
| `error`              | Connection or parser failure, when a listener exists                  |

Current pipeline ticket hooks do not emit `command:timeout` or `command:abort`.

## **29.2 Internal observability records**

| Record                           | When created                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| `pipeline:start`                 | Non-empty pipeline is encoded and tickets/envelope are being prepared for submission |
| `pipeline:success`               | Every ticket Promise resolves                                                        |
| `pipeline:rejected`              | The envelope is rejected or dropped                                                  |
| `pipeline:expired-before-commit` | Every ticket was abandoned before commitment                                         |

These are observability records, not direct EventEmitter events.

## **29.3 Metrics**

| Metric             | Update point                                                        |
| ------------------ | ------------------------------------------------------------------- |
| `pipelines`        | Incremented once for a non-empty encoded pipeline before submission |
| `pipelineCommands` | Increased by the pipeline command count before submission           |
| `commandsSent`     | Increased by ticket count when the envelope commits                 |
| `pending`          | Updated when all tickets enter the FIFO                             |
| `maxPendingSeen`   | Updated after commitment                                            |
| `commandsResolved` | Increased as successful replies settle tickets                      |
| `commandsRejected` | Increased for Redis errors or envelope rejection                    |
| `timeouts`         | Increased per timed-out ticket                                      |
| `aborts`           | Increased per aborted ticket                                        |
| `ambiguousWrites`  | Increased when timeout or abort occurs after commitment             |

A non-empty pipeline can increment `pipelines` and `pipelineCommands` even if transport admission is later rejected.

---

# **30. Error Inventory**

| Error / Code                   | Trigger                                                     | Delivery stage                  | Result                                       |
| ------------------------------ | ----------------------------------------------------------- | ------------------------------- | -------------------------------------------- |
| `REDIS_COMMAND_INVALID`        | A pipeline item is not a non-empty command array            | Before admission                | Pipeline Promise rejects                     |
| `REDIS_COMMAND_DENIED`         | Any command is denied by active policy                      | `not_admitted`                  | Whole pipeline rejects; nothing is sent      |
| `REDIS_COMMAND_ENCODE_FAILED`  | Any command cannot be encoded                               | `not_admitted`                  | Whole pipeline rejects; nothing is sent      |
| `REDIS_COMMAND_NOT_ADMITTED`   | Unexpected synchronous submission failure                   | `not_admitted`                  | All ticket Promises reject                   |
| `REDIS_NOT_READY`              | Connection fail-fast offline policy rejects envelope        | `not_admitted`                  | All ticket Promises reject                   |
| `REDIS_OFFLINE_QUEUE_OVERFLOW` | Offline queue cannot accept envelope under `error` strategy | `not_admitted`                  | All ticket Promises reject                   |
| `REDIS_OFFLINE_QUEUE_DROPPED`  | Pipeline envelope is dropped                                | `not_admitted` or `not_written` | All ticket Promises reject                   |
| `REDIS_CONNECTION_CLOSED`      | Connection rejects pipeline admission or closes             | Stage-dependent                 | Pipeline rejects                             |
| `REDIS_COMMAND_TIMEOUT`        | One or more ticket timers expire                            | Current ticket delivery         | Pipeline Promise rejects on first timeout    |
| `REDIS_COMMAND_ABORTED`        | Shared signal aborts ticket(s)                              | Current ticket delivery         | Pipeline Promise rejects on first abort      |
| Redis server error             | Redis returns an error for one command                      | `reply_received`                | Pipeline Promise rejects                     |
| Disconnect error               | Main connection is lost with committed tickets              | Usually `possibly_written`      | Pipeline rejects; execution can be ambiguous |

## **30.1 Internal defensive error**

The internal executor contains:

```txt
pipeline(commands) expects an array of command arrays.
```

with code:

```txt
REDIS_COMMAND_INVALID
```

However, the public `pipeline()` method calls the executor directly only when the first argument is already an array. A non-array first argument creates a builder instead.

---

# **31. Redis Request/Reply Separation**

## **31.1 Direct pipeline**

| Layer                  | Behavior                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------- |
| RawNode Redis sends    | Multiple RESP-encoded commands, flattened into one ordered `Buffer[]` envelope        |
| Redis normally replies | ⚠️ **External Redis behavior:** one reply per command, in command order               |
| RawNode Redis exposes  | A result array when every ticket resolves; a rejected Promise when any ticket rejects |

## **31.2 Detailed pipeline**

| Layer                  | Behavior                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| RawNode Redis sends    | Same command sequence as ordinary pipeline mode                                           |
| Redis normally replies | ⚠️ **External Redis behavior:** one command-specific reply per command                    |
| RawNode Redis exposes  | `{ results, commands, count }` on complete success; `commands` contains redacted previews |

## **31.3 Generated simple method**

| Layer                  | Behavior                                                             |
| ---------------------- | -------------------------------------------------------------------- |
| RawNode Redis sends    | Uppercase generated command name followed by every supplied argument |
| Redis normally replies | ⚠️ **External Redis behavior:** command-specific reply or error      |
| RawNode Redis exposes  | The same parsed result or rejection supplied by `sendCommand()`      |

## **31.4 Scan iterator**

| Layer                  | Behavior                                                       |
| ---------------------- | -------------------------------------------------------------- |
| RawNode Redis sends    | Repeated scan-family commands using each returned cursor       |
| Redis normally replies | ⚠️ **External Redis behavior:** next cursor and page values    |
| RawNode Redis exposes  | Individual values or two-element pairs through async iteration |

---

# **32. Example — Direct Pipeline**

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

  const [setReply, getReply, ttlReply] = await redis.pipeline([
    ['SET', 'account:42:status', 'active', 'EX', 60],
    ['GET', 'account:42:status'],
    ['TTL', 'account:42:status'],
  ], {
    timeoutMs: 2_000,
  });

  const status = getReply === null
    ? null
    : Buffer.isBuffer(getReply)
      ? getReply.toString('utf8')
      : String(getReply);

  console.log({
    setReply,
    status,
    ttlReply,
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* All three command arrays are validated before admission.
* All commands are encoded before admission.
* Three tickets are committed together in one envelope.
* The results correspond to input order.
* The bulk `GET` reply is normally a Buffer under current parser defaults.
* Cleanup is awaited.

---

# **33. Example — Fluent Builder With Raw Redis Option Tokens**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error(error);
});

try {
  await redis.connectAsync();

  const pipeline = redis.pipeline();

  pipeline
    .set('profile:42:state', 'active', 'PX', 30_000, 'NX')
    .hset(
      'profile:42',
      'name', 'Ada',
      'role', 'architect',
    )
    .hget('profile:42', 'role');

  console.log(pipeline.length());   // 3
  console.log(pipeline.commands()); // unredacted shallow copies

  const results = await pipeline.exec({
    timeoutMs: 2_000,
  });

  console.log(results);
  console.log(pipeline.length()); // 0
} finally {
  await redis.close({
    drain: true,
  });
}
```

---

# **34. Example — Detailed Pipeline Result**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.connectAsync();

  const detail = await redis.pipeline([
    ['SET', 'pipeline:detail', 'sensitive-value'],
    ['GET', 'pipeline:detail'],
  ], {
    detailed: true,
    timeoutMs: 2_000,
  });

  console.log(detail.count);    // 2
  console.log(detail.results);  // parsed replies
  console.log(detail.commands); // redacted command previews
} finally {
  await redis.close({
    drain: true,
  });
}
```

Detailed mode still rejects rather than returning this object when a command errors.

---

# **35. Example — Generated Structured `set()` and `hset()`**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.connectAsync();

  const setReply = await redis.set(
    'profile:42:lease',
    'active',
    {
      px: 30_000,
      nx: true,
    },
  );

  const createdFields = await redis.hset(
    'profile:42',
    {
      name: 'Ada',
      role: 'architect',
    },
  );

  const role = await redis.hget(
    'profile:42',
    'role',
  );

  console.log({
    setReply,
    createdFields,
    role: Buffer.isBuffer(role)
      ? role.toString('utf8')
      : role,
  });
} finally {
  await redis.close({
    drain: true,
  });
}
```

---

# **36. Example — Raw Generated Command With Dispatch Options**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const controller = new AbortController();

try {
  await redis.connectAsync();

  const result = await redis.commandRaw(
    ['GET', 'account:42'],
    {
      timeoutMs: 1_000,
      signal: controller.signal,
    },
  );

  console.log(result);
} finally {
  await redis.close({
    drain: true,
  });
}
```

Use `commandRaw()` instead of appending a JavaScript options object to an ordinary generated command call.

---

# **37. Example — Async Scan Iteration**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

const controller = new AbortController();

try {
  await redis.connectAsync();

  for await (const key of redis.scanIterator({
    match: 'account:*',
    count: 100,
    timeoutMs: 2_000,
    signal: controller.signal,
  })) {
    const text = Buffer.isBuffer(key)
      ? key.toString('utf8')
      : String(key);

    console.log(text);
  }
} finally {
  await redis.close({
    drain: true,
  });
}
```

The iterator issues as many `SCAN` commands as required by Redis’s returned cursors.

---

# **38. Performance and Resource Characteristics**

## **38.1 Synchronous pipeline preparation**

Before returning the pipeline Promise, the client synchronously performs:

* Command-array validation.
* Command-policy checks.
* Metadata construction.
* Encoding of every command.
* Flattened part-array allocation.
* One ticket allocation per command.
* One Promise allocation per ticket.
* Envelope allocation.

Large pipelines can consume significant event-loop time before transport submission.

## **38.2 Buffer-list encoding**

The pipeline encoder returns a flattened `Buffer[]`.

It does not perform a whole-pipeline `Buffer.concat()`.

The connection later writes the individual Buffer parts in order.

## **38.3 Transient encoding arrays**

The canonical pipeline encoder first creates one encoded part array per command and then allocates a flattened array.

Peak preparation memory therefore includes:

* Per-command part arrays.
* The flattened reference array.
* Newly allocated argument Buffers.
* Ticket and Promise objects.
* Command metadata and previews.

## **38.4 Pending-queue impact**

On commitment, all pipeline tickets are added to the pending reply FIFO at once.

A large pipeline can cause an immediate jump in:

```txt
pendingQueue.length
pending metric
maxPendingSeen
```

The current pending reply queue is not bounded by `maxPendingCommands`.

## **38.5 Offline-queue impact**

Before readiness, the complete pipeline is one offline envelope.

Its encoded byte size contributes to:

```txt
maxOfflineQueueBytes
```

while its envelope count contributes one entry to:

```txt
maxOfflineQueue
```

## **38.6 Builder allocation**

Each builder creates:

* One mutable command-state object.
* One builder object.
* One Proxy.
* Captured command arrays.

Ordinary generated command methods do not use this Proxy. They are installed prototype functions.

## **38.7 Scan iteration**

Scan iterators hold only current cursor state and issue one page command at a time. Returned values are yielded incrementally rather than collected by the iterator itself.

## **38.8 No benchmark claim**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **39. Security and Operational Safety**

## **39.1 Generated methods still execute raw Redis commands**

Generated methods are conveniences, not an authorization boundary.

`call()` and `commandRaw()` can execute arbitrary commands permitted by the active local policy and Redis server.

## **39.2 Builder inspection is unredacted**

```js
pipeline.commands()
```

returns raw shallow copies.

Do not log the result when it contains:

* Passwords.
* Tokens.
* Personal data.
* Session data.
* Script source.
* Function source.
* Sensitive values.

## **39.3 Detailed results redact previews, not wire data**

`detailed.commands` contains redacted previews.

The original command values are still encoded and sent to Redis.

## **39.4 Structured SET options are not validated for compatibility**

The generated `set()` wrapper can emit conflicting tokens when the supplied object requests them.

Redis remains the authority on command validity.

## **39.5 Pipeline failure is not rollback**

A rejected pipeline Promise does not prove that no command executed.

After commitment, delivery can be ambiguous, particularly after:

* Timeout.
* Abort.
* Mid-write socket loss.
* Disconnect before replies are received.

## **39.6 Binary arguments remain caller-owned**

Mutating a Buffer after pipeline submission can change bytes retained for later writing.

## **39.7 Unsupported generated commands are external behavior**

The method inventory does not prove server version support or ACL permission.

---

# **40. Confirmed Limitations and Edge Cases**

## **40.1 Pipelines use the main connection**

The base pipeline executor does not select a role pool or a topology node.

## **40.2 Blocking pipeline commands are not isolated automatically**

They remain in the main pipeline envelope.

## **40.3 A pipeline is not a transaction**

There is no automatic `MULTI`, `EXEC`, rollback, or optimistic locking.

## **40.4 One Redis command error rejects the whole return Promise**

No built-in partial result array is returned.

## **40.5 Other commands continue after the return Promise rejects**

The client does not cancel sibling tickets or Redis execution.

## **40.6 Pipeline timeout and abort hooks do not emit direct command events**

Current pipeline tickets update metrics but do not emit `command:timeout` or `command:abort`.

## **40.7 A partly canceled pipeline can still write every command**

The envelope expires only when every ticket is abandoned before commitment.

## **40.8 The builder does not use specialized generated shaping**

Structured `set()` objects, object-form `hset()`, and `del()` array flattening do not apply to dynamic builder calls.

## **40.9 Builder command names are not manifest-validated**

Typos become uppercase Redis command names.

## **40.10 Builder command state is mutable**

Do not mutate or concurrently execute the same builder while `exec()` is pending.

## **40.11 `commands()` is only a shallow copy**

Nested values and binary payloads remain shared.

## **40.12 Generated methods do not accept generic dispatch options**

Except for `commandRaw()` and the scan iterators, supplied values are Redis command arguments.

## **40.13 `get()` ignores extra JavaScript arguments**

Its specialized signature includes only `key`.

## **40.14 Generated methods do not validate Redis command arity**

Most wrappers send the supplied arguments unchanged and let Redis determine validity.

## **40.15 Method availability is static**

It is not negotiated with the connected Redis server.

## **40.16 Scan iterator page-shape mismatches end iteration silently**

The iterator does not construct an explicit malformed-scan-reply error.

## **40.17 Scan results are not deduplicated**

Duplicates and concurrent keyspace changes remain external Redis scan behavior.

## **40.18 Direct pipeline input is not cloned**

Keep command arrays and binary values unchanged until the Promise settles, especially when detailed results are requested.

---

# **41. Chapter Summary**

`RawNodeRedis` offers two pipeline forms:

```txt
pipeline(commandArrays, options)
        └─► immediate execution Promise

pipeline()
        └─► non-thenable fluent Proxy
                └─► exec(options)
```

Both forms converge on one pipeline executor that:

```txt
validates every command
        │
checks every command policy
        │
encodes the complete pipeline
        │
creates one ticket per command
        │
places all tickets in one envelope
        │
submits that envelope to the main connection
        │
commits all tickets together
        │
matches replies in command order
        │
returns all results only when every ticket resolves
```

The pipeline envelope provides ordered, grouped transport admission—not Redis transaction semantics.

Generated command methods are installed once on `RawNodeRedis.prototype`. The current runtime surface contains 180 installer-defined methods:

```txt
170 simple command forwarders
6 specialized command methods
4 async scan iterators
```

Direct generated methods call `sendCommand()` and inherit its command policy, reply correlation, timeout defaults, blocking-role routing, and delivery semantics. The fluent pipeline builder instead performs generic command capture, so specialized `set()`, `hset()`, and `del()` shaping does not apply inside the builder.

Reply: “Begin Chapter 7” to continue.
