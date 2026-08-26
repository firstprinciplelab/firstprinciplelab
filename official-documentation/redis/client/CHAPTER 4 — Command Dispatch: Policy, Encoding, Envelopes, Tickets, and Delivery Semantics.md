# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 4 — Command Dispatch: Policy, Encoding, Envelopes, Tickets, and Delivery Semantics**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/parser.js`, `src/redis/core/encoders.js`, `src/redis/utils/encoders.js`, `src/redis/dispatch/CommandEnvelope.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/dispatch/WireReplyQueue.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/commands/metadata.js`, `src/redis/commands/methods.js`, `src/redis/security/redaction.js`, `src/redis/pool/ConnectionPool.js`, `src/redis/public/errors.js`, `src/redis/index.js`, `package.json`
> Source status: Current source verified for this chapter.

# **1. Command Dispatch Overview**

`sendCommand()` is the central application-to-Redis dispatch API in `RawNodeRedis`. It accepts a raw Redis command array, validates its shape, evaluates the active client-side command policy, optionally redirects blocking work to a dedicated role client, encodes every argument into RESP command parts, creates a command ticket and transport envelope, submits that envelope to `RedisConnection`, and returns the ticket’s Promise.

The dispatch path deliberately separates:

```txt
caller Promise ownership
transport admission
wire commitment
socket writing
Redis reply consumption
```

That separation allows the client to distinguish commands that were never admitted, commands waiting offline, commands admitted but not written, commands that may have reached Redis, commands fully handed to the socket but still awaiting replies, and commands whose replies have been received.

---

# **2. What Problem Does the Command-Dispatch Path Solve?**

A Redis command is not complete merely because JavaScript called `socket.write()`. The client must preserve several independent guarantees and uncertainties.

## **2.1 Challenge 1 — JavaScript calls need independent Promises**

A Redis connection carries an ordered stream of command bytes and reply frames. Application code instead expects:

```js
const result = await redis.sendCommand(['GET', 'account:42']);
```

Each call therefore needs its own Promise owner and lifecycle state.

`RawNodeRedis` creates one `CommandTicket` for each command. The ticket owns:

* The caller-facing Promise.
* Command identity and metadata.
* Timeout and `AbortSignal` handling.
* Admission, commit, write, and completion timestamps.
* Delivery and ambiguity fields.
* Independent caller and wire settlement state.

## **2.2 Challenge 2 — Acceptance is not the same as writing**

A command can be:

* Rejected before transport admission.
* Retained in an offline queue.
* Accepted into the online write batch.
* Committed immediately before its first socket write.
* Partly written when backpressure or failure occurs.
* Fully handed to `socket.write()` but still awaiting a reply.

The dispatch path represents those stages explicitly rather than treating all accepted calls as equivalent.

## **2.3 Challenge 3 — Caller cancellation does not necessarily cancel Redis work**

A timeout or abort can happen before or after wire commitment.

Before commitment, the envelope can be abandoned and skipped without writing it.

After commitment, the command may already be entering the socket stream. Rejecting the caller does not remove its FIFO position; its eventual reply still has to be consumed so later replies remain aligned.

## **2.4 Challenge 4 — Blocking commands can hold a shared connection**

Commands such as `BLPOP`, `XREAD ... BLOCK`, and `MONITOR` can occupy a Redis connection.

When role pools are enabled, `sendCommand()` can execute commands classified as blocking through a lazily created `blocking` role pool instead of the main command connection.

## **2.5 Challenge 5 — Client-side policy must run before bytes are admitted**

Dangerous commands can be denied locally before encoding, queueing, or socket activity.

The current policy implementation recognizes a fixed set of dangerous commands and dangerous subcommands. It does not rely on a Redis error after the command has already been sent.

## **2.6 Challenge 6 — Binary input must retain exact payload bytes**

The canonical encoder supports strings, Buffers, typed-array views, ArrayBuffers, numbers, BigInts, booleans, `null`, and compatibility string coercion.

The encoder returns a `Buffer[]` rather than concatenating every command into one large Buffer. The connection later writes those parts in order.

## **2.7 Source-backed solution**

| Concern                         | Current mechanism                                          |
| ------------------------------- | ---------------------------------------------------------- |
| Per-call Promise                | `CommandTicket.promise`                                    |
| Local command policy            | `assertCommandAllowed()`                                   |
| Blocking-work isolation         | `withRole('blocking', ...)`                                |
| RESP command framing            | `encodeCommandParts()`                                     |
| Atomic transport-admission unit | `CommandEnvelope`                                          |
| Offline versus online admission | `RedisConnection.submit()` receipt                         |
| Reply-order ownership           | Ticket insertion into `WireReplyQueue` on commit           |
| Timeout and abort state         | `CommandTicket.configureTimeout()`                         |
| Ambiguous post-commit failures  | Delivery and `ambiguous` fields                            |
| Normal reply versus push        | `ProtocolDemultiplexer` before queue shifting              |
| Redis error correlation         | The next committed ticket is rejected with the reply error |

---

# **3. Scope and API Classification**

| Surface                              | Classification                     | Purpose                                                  | Direct application use             |
| ------------------------------------ | ---------------------------------- | -------------------------------------------------------- | ---------------------------------- |
| `sendCommand(args, options)`         | Public instance API                | Dispatch one raw Redis command                           | Yes                                |
| Generated command methods            | Generated runtime API              | Build command arrays and call `sendCommand()`            | Yes; fully documented in Chapter 6 |
| `_sendEncoded(parts, options, meta)` | 🔒 Internal machinery              | Dispatch an already encoded command                      | No                                 |
| `CommandTicket`                      | 🔒 Internal machinery              | Caller/wire lifecycle ownership                          | No                                 |
| `CommandEnvelope`                    | 🔒 Internal machinery              | Transport-admission and write unit                       | No                                 |
| `WireReplyQueue`                     | 🔒 Internal machinery              | FIFO of committed tickets                                | No                                 |
| `RedisConnection.submit()`           | Visible but unstable subsystem API | Admit an envelope into offline or online transport state | Do not bypass `sendCommand()`      |
| Command metadata                     | Internal dispatch policy data      | Classify command behavior                                | Not a stable client API            |
| `ProtocolDemultiplexer`              | 🔒 Internal machinery              | Separate replies and pushes                              | No                                 |

Ordinary convenience methods installed by `installCommandMethods(RawNodeRedis)` ultimately call `sendCommand()`. For example, the generated `get(key)` method executes:

```js
this.sendCommand(['GET', key]);
```

The specialized generated `set()`, `hset()`, `del()`, `call()`, and `commandRaw()` methods also converge on this command path.

---

# **4. `sendCommand()` API Contract**

## **4.1 Signature**

```js
sendCommand(args, options = {}): Promise<unknown>
```

| Parameter | Expected form   | Required | Meaning                                               |
| --------- | --------------- | -------: | ----------------------------------------------------- |
| `args`    | Non-empty array |      Yes | Redis command token followed by its arguments         |
| `options` | Object          |       No | Timeout, abort, role-routing, and diagnostic controls |

The return value is a Promise for the parsed Redis reply.

With documented array and options inputs, command-shape, policy, and encoding failures are converted into rejected Promises. Passing a malformed options value such as `null` is outside the method’s object-options contract and can fail before the method reaches its internal rejection path.

## **4.2 Command options**

| Option             | Type                                   |             Computed default | Effect                                                                         |
| ------------------ | -------------------------------------- | ---------------------------: | ------------------------------------------------------------------------------ |
| `timeoutMs`        | Number or number-coercible value       | `options.timeouts.defaultMs` | Caller timeout for the command ticket; values greater than zero create a timer |
| `signal`           | `AbortSignal`-compatible object        |                  `undefined` | Rejects the caller when aborted                                                |
| `commandName`      | Any truthy value convertible to string |       Derived from `args[0]` | Overrides the ticket, event, and diagnostic command name                       |
| `dedicated`        | Boolean                                |      Not explicitly assigned | `false` disables automatic blocking-role routing                               |
| `role`             | String                                 |                  `undefined` | The value `blocking` prevents recursive blocking-role routing                  |
| `acquireTimeoutMs` | Number                                 |   Pool’s acquisition default | Bounds automatic blocking-pool acquisition, not the command ticket itself      |

Unknown option fields are not forwarded to `RedisConnection.submit()` and have no direct effect in this command path.

## **4.3 Timeout precedence**

The timeout is selected as:

```js
options.timeoutMs
  ?? client.options.timeouts?.defaultMs
  ?? 0
```

Current profile defaults are:

| Profile      | Default command timeout |
| ------------ | ----------------------: |
| `compat`     |          `0` — disabled |
| `enterprise` |                `5000ms` |

A per-call value of `0` disables the ticket timer even under the enterprise profile.

The timeout begins when the ticket is configured, before the envelope is submitted. It therefore includes:

* Offline-queue waiting.
* Online-batch waiting.
* Socket backpressure before completion.
* Redis execution and reply time.

For an automatically role-routed blocking command, pool acquisition occurs before the role client creates its ticket. `timeoutMs` does not include that acquisition wait; `acquireTimeoutMs` controls the acquisition stage.

## **4.4 Input mutation**

`sendCommand()` does not intentionally modify the supplied command array.

However:

* Event previews are shallow copies.
* Buffer arguments can be retained by reference.
* ArrayBuffer and typed-array arguments can become Buffer views over the same backing memory.
* Automatically role-routed commands are encoded after asynchronous pool acquisition.

Treat the command array and all binary arguments as immutable after calling `sendCommand()`.

---

# **5. Command Input Model**

## **5.1 Minimum command shape**

The client-level shape check requires only:

```txt
args is an Array
args.length > 0
```

It does not separately require that `args[0]` be a non-empty string.

The recommended command token forms are:

```js
['GET', 'key']
[Buffer.from('GET'), Buffer.from('key')]
```

A string or `Buffer` command token is also the reliable form for command-policy recognition.

## **5.2 Supported argument conversion**

The client calls the canonical encoder with its default encoder policy.

| JavaScript input                         | Encoded Redis bulk payload | Allocation or ownership behavior          |
| ---------------------------------------- | -------------------------- | ----------------------------------------- |
| `string`                                 | UTF-8 bytes                | New Buffer is allocated                   |
| `Buffer`                                 | Existing Buffer bytes      | Original Buffer reference is retained     |
| `Uint8Array` or another ArrayBuffer view | View bytes                 | Buffer view uses the same backing memory  |
| `ArrayBuffer`                            | ArrayBuffer bytes          | Buffer view uses the same backing memory  |
| Finite `number`                          | Decimal text               | New Buffer is allocated                   |
| `bigint`                                 | Decimal text               | New Buffer is allocated                   |
| `true` / `false`                         | `true` / `false`           | Shared cached Buffers                     |
| `null`                                   | `null`                     | Shared cached Buffer                      |
| `undefined`                              | Not encoded                | Rejected by the encoder                   |
| Other values                             | `String(value)`            | New Buffer under the compatibility policy |

> **No automatic JSON conversion**
>
> An object supplied as a command argument is not JSON-stringified. Under the current compatibility encoder policy, a plain object normally becomes the text `[object Object]`.

## **5.3 Binary ownership warning**

For a direct, non-role-routed command, encoding happens synchronously before `sendCommand()` returns. String and numeric arguments have already been copied at that point.

Buffer and binary-view arguments remain referenced by the encoded parts until the envelope is written or released.

This is unsafe:

```js
const command = Buffer.from('GET');
const key = Buffer.from('account:42');

const replyPromise = redis.sendCommand([command, key]);

// Do not mutate either Buffer while the command can still be queued or written.
command.write('DEL');
key.fill(0);
```

The policy check observes the Buffer’s contents before transport admission, but the encoder keeps the same Buffer reference. A later mutation can change the bytes actually handed to the socket.

## **5.4 Typed-array command-token limitation**

`commands/metadata.js` decodes a `Buffer` command token as UTF-8 but stringifies other typed-array views. The encoder, by contrast, treats typed arrays as binary command bytes.

As a result, client-side policy classification is not reliable when `args[0]` is a non-Buffer typed array.

Use a string or `Buffer` for the command token.

---

# **6. Reply Model**

`sendCommand()` does not apply command-specific result normalization. It resolves with the value produced by the parser and protocol demultiplexer.

Under the current parser defaults:

| Redis reply category          | Default JavaScript shape                     |
| ----------------------------- | -------------------------------------------- |
| Simple string                 | `string`                                     |
| Bulk string                   | `Buffer`                                     |
| Null bulk or null aggregate   | `null`                                       |
| Integer within the safe range | `number`                                     |
| Array                         | JavaScript array containing parsed values    |
| RESP3 map                     | `Map`, unless parser options request objects |
| RESP3 set                     | `Set`, unless parser options request arrays  |
| Redis error reply             | Rejected Promise with an augmented Error     |

Setting:

```js
parserOptions: {
  returnBuffers: false,
}
```

changes bulk strings to UTF-8 strings at the parser layer.

The client does not provide a per-command `returnBuffers` option.

## **6.1 RESP3 attributes**

When the demultiplexer associates RESP3 attributes with a normal reply, the attributes are stored on the internal ticket:

```js
ticket.attributes
```

The caller’s Promise resolves with the reply value only. `sendCommand()` does not return a wrapper containing those attributes.

---

# **7. Full Command-Dispatch Flow**

```txt
sendCommand(args, options)
        │
        ├─► derive diagnostic command name
        │
        ├─► require a non-empty Array
        │
        ├─► assertCommandAllowed(args, commandPolicy)
        │       └─► frozen command metadata
        │
        ├─► command classified as blocking?
        │       roles.enabled === true?
        │       dedicated !== false?
        │       role !== "blocking"?
        │
        │       yes
        │        └─► acquire blocking role client
        │             └─► roleClient.sendCommand(...)
        │
        └─► direct command path
                │
                ├─► encodeCommandParts(args)
                │       └─► Buffer[]
                │
                └─► _sendEncoded(parts, options, metadata)
                        │
                        ├─► closed-state gate
                        ├─► create CommandTicket
                        ├─► configure timeout / AbortSignal
                        ├─► create CommandEnvelope
                        ├─► emit command:start
                        └─► connection.submit(envelope)
                                │
             ┌──────────────────┴───────────────────┐
             │                                      │
             ▼                                      ▼
       connection not ready                  connection ready
             │                                      │
             ▼                                      ▼
       offline admission                      online write batch
       delivery=queued_offline                delivery=admitted
             │                                      │
             └──────────────────┬───────────────────┘
                                ▼
                        envelope commit
                                │
                      ticket.markCommitted()
                                │
                      pendingQueue.push(ticket)
                                │
                                ▼
                       first socket write
                    delivery=possibly_written
                                │
                                ▼
                     all parts handed to socket
                 delivery=written_reply_missing
                                │
                                ▼
                         parser response
                                │
                                ▼
                    ProtocolDemultiplexer
                     ├─ push ─► no ticket removed
                     └─ reply
                           │
                           ▼
                    pendingQueue.shift()
                     ├─ value ─► resolveWire()
                     └─ Error ─► rejectWire()
                                │
                                ▼
                    delivery=reply_received
```

---

# **8. Stage 1 — Command-Name Derivation**

Before entering the method’s main `try` block, the client derives a diagnostic command name.

```js
const command = normalizeCommandName(
  args,
  options.commandName,
);
```

## **8.1 Normal behavior**

When `commandName` is absent:

* A Buffer token is decoded as UTF-8.
* Other values are passed through `String()`.
* The result is converted to uppercase.

```js
['get', 'key']                 // diagnostic name: GET
[Buffer.from('ping')]          // diagnostic name: PING
```

## **8.2 `commandName` is a diagnostic override**

When `options.commandName` is truthy, its uppercase string form becomes the ticket and observability name.

It does **not**:

* Replace `args[0]`.
* Change the RESP bytes.
* Change the policy command inspected by `assertCommandAllowed()`.
* Route a different Redis command.

```js
await redis.sendCommand(['PING'], {
  commandName: 'health_probe',
});
```

RawNode Redis still sends `PING`, while ticket diagnostics use `HEALTH_PROBE`.

> **Operational caution**
>
> A misleading `commandName` can cause events, metrics, and ticket-related errors to identify a different name from the command that was actually sent.

---

# **9. Stage 2 — Command-Shape Validation**

The internal assertion is:

```js
if (!Array.isArray(args) || args.length === 0) {
  throw new RawNodeRedisError(
    'Redis command must be a non-empty array.',
    { code: 'REDIS_COMMAND_INVALID' },
  );
}
```

Because `sendCommand()` catches this assertion, documented invocations receive a rejected Promise:

```js
await redis.sendCommand([]);
// Rejects with code REDIS_COMMAND_INVALID
```

At this stage:

* No ticket exists.
* No envelope exists.
* No timeout exists.
* Nothing enters an offline or pending queue.
* `command:start` is not emitted.
* No Redis bytes are encoded or sent.

The shape check does not validate every argument. Detailed argument validation belongs to the encoder stage.

---

# **10. Stage 3 — Command Policy and Metadata**

`sendCommand()` next calls:

```js
const metadata = assertCommandAllowed(
  args,
  this.options.commandPolicy || {},
);
```

The returned metadata object is frozen.

## **10.1 Profile defaults**

| Profile      | `commandPolicy.mode` | `commandPolicy.dangerous` |
| ------------ | -------------------- | ------------------------- |
| `compat`     | `compat`             | `allow`                   |
| `enterprise` | `strict`             | `deny`                    |

The effective dangerous-command policy is:

```txt
policy.dangerous
or
"deny" when policy.mode === "strict"
or
"allow"
```

Only the literal effective value `allow` permits a command classified as dangerous.

## **10.2 Top-level dangerous commands**

The current metadata source classifies these command names as dangerous:

```txt
FLUSHALL
FLUSHDB
SHUTDOWN
DEBUG
MODULE
MIGRATE
REPLICAOF
SLAVEOF
SWAPDB
ACL
```

## **10.3 Dangerous subcommands**

These command/subcommand combinations are also classified as dangerous:

| Command    | Dangerous subcommands                                         |
| ---------- | ------------------------------------------------------------- |
| `CONFIG`   | `SET`, `REWRITE`, `RESETSTAT`                                 |
| `SCRIPT`   | `FLUSH`, `KILL`                                               |
| `FUNCTION` | `FLUSH`, `DELETE`, `RESTORE`, `KILL`                          |
| `CLUSTER`  | `RESET`, `FAILOVER`, `FORGET`, `MEET`, `REPLICATE`, `SETSLOT` |

## **10.4 Policy-denial result**

A denied command produces:

```txt
Class: RedisCommandPolicyError
Code: REDIS_COMMAND_DENIED
Message: Redis command <NAME> is denied by the active command policy.
Delivery: not_admitted
```

The error also contains:

```js
details: {
  policy: effectiveDangerousPolicy,
}
```

A denial occurs before:

* Blocking-role acquisition.
* Encoding.
* Ticket creation.
* Event emission.
* Offline admission.
* Socket activity.

The client increments its denied-command metrics and records an internal `command:denied` observability record. It does not emit a public `command:denied` event.

## **10.5 What the current policy does not implement**

The current standalone client policy does not provide:

* A general command allowlist.
* A general command denylist beyond recognized dangerous commands.
* Argument-level validation for ordinary commands.
* Redis ACL enforcement.
* A prohibition on connection-scoped commands.
* Rejection of unknown command names.
* Automatic retry enforcement.
* A use of `unknownClusterKeys` in the standalone `sendCommand()` path.

Unknown command names are ordinarily encoded and sent. Redis then controls the resulting server reply.

---

# **11. Static Command Metadata**

Metadata is calculated from command-name sets plus limited argument inspection.

| Field              | Meaning                                                | Used directly by `sendCommand()`? |
| ------------------ | ------------------------------------------------------ | --------------------------------: |
| `name`             | Normalized command name                                |                               Yes |
| `readOnly`         | Static read-only classification                        |                  Stored on ticket |
| `write`            | Inverse-style write classification                     |                  Stored on ticket |
| `blocking`         | Whether the command is classified as blocking          |             Yes, for role routing |
| `dangerous`        | Whether policy should inspect it                       |                               Yes |
| `connectionScoped` | Whether it alters or depends on connection-local state |                    No enforcement |
| `idempotent`       | Static retry classification input                      |                  Stored on ticket |
| `nonIdempotent`    | Static non-idempotent classification                   |                  Stored on ticket |
| `retryClass`       | `read`, `idempotent-write`, or `non-idempotent-write`  |    Added to ticket-related errors |

## **11.1 Blocking classifications**

```txt
BLPOP
BRPOP
BRPOPLPUSH
BLMOVE
BZPOPMIN
BZPOPMAX
XREAD
XREADGROUP
WAIT
WAITAOF
MONITOR
```

`XREAD` and `XREADGROUP` are considered blocking only when an argument stringifies to `BLOCK`.

All other commands in the set are considered blocking regardless of their remaining arguments.

## **11.2 Connection-scoped classifications**

```txt
AUTH
HELLO
SELECT
CLIENT
READONLY
READWRITE
ASKING
WATCH
UNWATCH
MULTI
EXEC
DISCARD
SUBSCRIBE
UNSUBSCRIBE
PSUBSCRIBE
PUNSUBSCRIBE
SSUBSCRIBE
SUNSUBSCRIBE
MONITOR
QUIT
```

`sendCommand()` does not automatically isolate all of these commands.

Raw use of connection-scoped commands can mutate the main connection’s protocol or server-side connection state. Higher-level transaction, Pub/Sub, lifecycle, and role APIs should be used where the client provides them.

## **11.3 Read-only classifications**

The final read-only set is:

```txt
GET MGET
HGET HMGET HGETALL HEXISTS HLEN HKEYS HVALS
LRANGE LINDEX LLEN
SCARD SISMEMBER SMEMBERS SRANDMEMBER
ZCARD ZCOUNT ZRANGE ZRANGEBYSCORE ZRANK ZSCORE ZMSCORE
EXISTS TYPE TTL PTTL STRLEN GETRANGE BITCOUNT PFCOUNT
XREAD XRANGE XREVRANGE XLEN XPENDING XINFO
PING ECHO INFO TIME DBSIZE
SCAN SSCAN HSCAN ZSCAN
COMMAND ROLE
```

Although `SCRIPT`, `FUNCTION`, `CLUSTER`, and `SENTINEL` appear in the source’s initial candidate set, executable code explicitly excludes them from the final `readOnly` classification.

## **11.4 Statically idempotent write classifications**

```txt
SET MSET DEL UNLINK
EXPIRE PEXPIRE EXPIREAT PEXPIREAT PERSIST
HSET HMSET HDEL
SADD SREM
ZADD ZREM
LTRIM
RENAME RENAMENX
XACK XDEL XTRIM
SCRIPT FUNCTION
```

## **11.5 Statically non-idempotent write classifications**

```txt
INCR INCRBY INCRBYFLOAT
DECR DECRBY
APPEND
LPUSH RPUSH LPOP RPOP LINSERT
SPOP SMOVE
ZINCRBY
XADD
PUBLISH SPUBLISH
EVAL EVALSHA
FCALL
```

## **11.6 Retry-class calculation**

```txt
readOnly === true
    └─► retryClass = "read"

otherwise, idempotent === true
    └─► retryClass = "idempotent-write"

otherwise
    └─► retryClass = "non-idempotent-write"
```

> **No automatic command retry**
>
> `RawNodeRedis.sendCommand()` stores this metadata and ticket-related errors can receive `retryClass`, but this method does not automatically retry a failed command.

The classification is static by command name except for:

* `XREAD` / `XREADGROUP` blocking detection.
* Dangerous subcommand detection.

It is not proof that retrying a specific command with specific arguments is safe.

---

# **12. Automatic Blocking-Role Dispatch**

A command is redirected to the blocking role only when all four conditions are true:

```txt
metadata.blocking === true
roles.enabled === true
options.dedicated !== false
options.role !== "blocking"
```

## **12.1 Dispatch flow**

```txt
mainClient.sendCommand(blockingArgs)
        │
        ├─► shape validation
        ├─► policy validation
        ├─► blocking classification
        │
        ▼
withRole("blocking", handler)
        │
        ├─► lazily create blocking ConnectionPool
        ├─► acquire a connected duplicate client
        │
        ▼
roleClient.sendCommand(
  blockingArgs,
  {
    ...options,
    dedicated: false,
    role: "blocking"
  }
)
        │
        ▼
await command Promise
        │
        ▼
release role lease in finally
```

## **12.2 Pool acquisition controls**

The main client passes:

```js
{
  timeoutMs: options.acquireTimeoutMs,
  signal: options.signal,
}
```

to the pool acquisition.

Consequences:

* `acquireTimeoutMs` bounds waiting for a pool resource.
* `timeoutMs` starts only after a role client is acquired and creates the command ticket.
* The same signal can abort both acquisition and the later command.
* Aborting during acquisition produces a pool error, not a command-ticket abort error.

## **12.3 Default blocking-pool capacity**

The client’s computed fallback for a blocking pool is:

```txt
min = 0
max = 16
acquireTimeoutMs = 5000
idleTimeoutMs = 30000
```

Profile or per-call pool overrides can replace these values.

## **12.4 Disabling dedicated dispatch**

```js
await redis.sendCommand(
  ['BLPOP', 'jobs', '5'],
  {
    dedicated: false,
  },
);
```

This executes the command through the current client instead of acquiring a blocking role.

⚠️ **External Redis behavior:** a blocking command on the main connection can delay later replies on that connection until Redis completes the blocking operation.

## **12.5 `role` does not select an arbitrary pool**

Setting:

```js
{ role: 'blocking' }
```

does not itself acquire a blocking client. In this method it acts as a recursion guard that prevents another blocking-role redirect.

## **12.6 Event and metric ownership**

The executing role client creates the ticket and emits command events.

Therefore, automatically routed commands do not increment the original client’s direct `commandsSent`, timeout, or resolution counters. They are represented by the leased duplicate client and by the parent’s pool state.

The original client does not forward the role client’s `command:start`, `command:timeout`, or `command:abort` EventEmitter events.

---

# **13. Stage 4 — RESP Command Encoding**

The client imports:

```js
encodeCommandParts
```

from:

```txt
src/redis/utils/encoders.js
```

That file is a compatibility re-export. The canonical implementation is:

```txt
src/redis/core/encoders.js
```

No encoder logic resides in the compatibility wrapper.

## **13.1 Output shape**

For a command containing `N` arguments, the canonical encoder returns:

```txt
1 + (N × 3) Buffer parts
```

The parts are:

```txt
array header
bulk header for argument 0
argument 0 bytes
CRLF
bulk header for argument 1
argument 1 bytes
CRLF
...
```

For:

```js
['SET', 'a', '1']
```

the logical wire framing is:

```txt
*3\r\n
$3\r\nSET\r\n
$1\r\na\r\n
$1\r\n1\r\n
```

The client retains the flattened `Buffer[]`; it does not call `Buffer.concat()` for `sendCommand()`.

## **13.2 Encoder defaults used by `sendCommand()`**

The client calls:

```js
encodeCommandParts(args)
```

without encoder options.

Therefore, these canonical defaults apply:

| Encoder setting               |       Value |
| ----------------------------- | ----------: |
| Maximum arguments             | `1,000,000` |
| Maximum bulk argument bytes   |   `512 MiB` |
| Maximum encoded command bytes |     `1 GiB` |
| String encoding               |      `utf8` |
| Strict argument types         |     `false` |
| `null` as empty bulk string   |     `false` |
| Allow `undefined`             |     `false` |

The limits include the command token as an argument.

There is no per-command `sendCommand()` option for overriding these encoder settings.

## **13.3 Encoder validation**

The encoder rejects, among other conditions:

* `undefined` arguments.
* Non-finite numbers.
* Too many arguments.
* Bulk arguments over the configured limit.
* Commands whose total encoded bytes exceed the command limit.

## **13.4 Top-level encoding error**

Any encoding failure is wrapped as:

```txt
Class: RawNodeRedisError
Code: REDIS_COMMAND_ENCODE_FAILED
Delivery: not_admitted
Command: derived diagnostic command name
Cause: original encoder error
```

The wrapper preserves the original message when present.

For example, an undefined argument produces a top-level error similar to:

```txt
Message: Redis command argument is undefined
Code: REDIS_COMMAND_ENCODE_FAILED
Cause code: RESP_ENCODER_UNDEFINED_ARGUMENT
```

No ticket or envelope exists when encoding fails.

## **13.5 Header and argument allocation**

The canonical encoder reuses bounded caches for common array and bulk headers.

Argument handling differs:

```txt
string / number / bigint / fallback String(value)
        └─► copied into new Buffer

Buffer / typed-array view / ArrayBuffer
        └─► existing bytes or backing memory retained
```

This avoids an unconditional whole-command concatenation, but it does not establish an end-to-end zero-copy guarantee.

---

# **14. Stage 5 — Client-State Gate**

After encoding, the client enters internal `_sendEncoded()`.

It rejects before ticket creation when:

```txt
_destroyed === true
or
_closing === true
or
(_closed === true and failFastWhenClosed !== false)
```

The error is:

```txt
Class: RawNodeRedisError
Code: REDIS_CLIENT_CLOSED
Message: Redis client is closed.
Delivery: not_admitted
Pending: current committed pending-queue length
```

## **14.1 Validation precedes the closed-state check**

The source order is:

```txt
shape
policy
blocking-role decision
encoding
closed-state gate
```

As a result, a malformed, denied, or unencodable command can reject with its stage-specific error even when the client is already closed.

## **14.2 `failFastWhenClosed: false`**

When the client is marked closed but `failFastWhenClosed` is false, `_sendEncoded()` does not issue its own early closed error.

It still creates a ticket and envelope and submits them to the existing connection. The current `RedisConnection` ordinarily rejects that envelope as closed.

This option does not reopen the connection.

Destroyed and actively closing clients always use the early client-level rejection path.

---

# **15. Stage 6 — Command Ticket Creation**

A successful pre-dispatch path creates:

```js
new CommandTicket({
  command,
  argsPreview,
  metadata,
  hooks,
});
```

## **15.1 Ticket-owned state**

| Field         | Initial value                    | Meaning                                 |
| ------------- | -------------------------------- | --------------------------------------- |
| `id`          | Incrementing safe integer        | Internal command correlation identifier |
| `command`     | Diagnostic command name          | Used by events, metrics, and errors     |
| `argsPreview` | Redacted or shallow-copied array | Diagnostic preview                      |
| `metadata`    | Frozen metadata object           | Command classifications                 |
| `createdAt`   | Current time                     | Ticket creation                         |
| `admittedAt`  | `0`                              | Set after transport acceptance          |
| `committedAt` | `0`                              | Set when envelope commits               |
| `writtenAt`   | `0`                              | Set when write begins or completes      |
| `completedAt` | `0`                              | Set when wire outcome is consumed       |
| `delivery`    | `not_admitted`                   | Current delivery classification         |
| `state`       | `created`                        | Current ticket state                    |
| `attributes`  | `null`                           | RESP3 reply attributes, when present    |

## **15.2 Caller state versus wire state**

The ticket tracks two independent booleans:

```txt
caller settled?
wire settled?
```

This separation is essential after timeout or abort.

A caller can be settled while the wire position remains unresolved:

```txt
callerSettled = true
wireSettled = false
committedAt > 0
        │
        └─► timeout tombstone
```

## **15.3 Ticket state model**

```txt
created
  │
  ├─► timed_out ───────────────────────┐
  │                                    │
  ├─► aborted ─────────────────────────┤
  │                                    │
  ▼                                    │
admitted                               │
  │                                    │
  ▼                                    │
committed                              │
  │                                    │
  ▼                                    │
written                                │
  │                                    │
  ├─► resolved                         │
  └─► rejected                         │
                                       │
post-commit timeout/abort              │
  │                                    │
  └─► late wire reply consumed ────────┘
            state = late_reply_discarded
            for a late successful reply
```

A pre-commit timeout or abort makes the ticket `abandoned`; its envelope cannot commit.

---

# **16. Timeout and Abort Configuration**

The ticket timer and signal listener are configured before the envelope is created.

```js
ticket.configureTimeout(
  timeoutMs,
  options.signal,
  errorFactory,
);
```

## **16.1 Timeout error**

```txt
Name: RawNodeRedisError
Code: REDIS_COMMAND_TIMEOUT
Message: Redis command timed out after <timeoutMs>ms.
```

## **16.2 Abort error**

```txt
Name: RawNodeRedisError
Code: REDIS_COMMAND_ABORTED
Message: Redis command aborted.
```

`CommandTicket` augments these errors with:

```txt
command
ticketId
delivery
ambiguous
retryClass
```

## **16.3 Error-class nuance**

The timeout and abort factory creates a native `Error` and assigns:

```js
error.name = 'RawNodeRedisError';
```

It does not construct the exported `RawNodeRedisError` class.

Therefore, timeout and abort handling should primarily use stable fields such as:

```js
error.code
error.delivery
error.ambiguous
error.command
error.ticketId
error.retryClass
```

rather than relying exclusively on:

```js
error instanceof RawNodeRedisError
```

## **16.4 Timer references**

When:

```js
client.options.unrefTimers === true
```

the ticket timeout timer is unreferenced.

Current computed defaults are:

```txt
compat profile: false
enterprise profile: true
```

## **16.5 Signal cleanup**

The ticket removes its abort listener when:

* The caller and wire outcome settle normally.
* The command times out.
* The command is aborted.
* A transport or Redis error settles the ticket.

A committed timeout tombstone does not retain the `AbortSignal` listener.

---

# **17. Stage 7 — Command Envelope Creation**

The client wraps the ticket and encoded parts in:

```js
new CommandEnvelope(parts, [ticket], {
  atomic: true,
  meta: {
    command,
    argsPreview,
  },
  onCommit,
  onWritten,
  onReject,
  onExpired,
});
```

## **17.1 Envelope state and accounting**

The envelope records:

* An internal envelope ID.
* Encoded chunks.
* Tickets.
* Total bytes.
* Part count.
* Command count.
* Creation, offline, commit, write-start, and written timestamps.
* State.
* Diagnostic metadata.
* Lifecycle callbacks.

## **17.2 `atomic: true` meaning**

The client sets the envelope’s `atomic` property to true.

The current connection does not branch on that property. Effective transport grouping comes from treating the entire envelope as one write-batch entry and processing that entry’s chunks in order.

> **Not Redis transaction atomicity**
>
> This does not create `MULTI`/`EXEC`, rollback, or all-or-nothing Redis execution. It also does not prevent a socket failure from occurring after only part of a command has been written.

## **17.3 Abandoned envelopes**

The envelope is abandoned when all its tickets were cancelled before commitment.

At commit time, an abandoned envelope:

1. Changes to `expired`.
2. Calls its expiration callback.
3. Releases encoded chunks and metadata.
4. Does not mark its ticket committed.
5. Does not enter the pending reply queue.
6. Does not write command bytes.

---

# **18. `command:start` Event**

After constructing the ticket and envelope, but before transport submission, the client emits:

```js
command:start
```

Payload:

```js
{
  command,
  pending,
  argsPreview,
  ticketId,
}
```

| Payload field | Meaning                                                            |
| ------------- | ------------------------------------------------------------------ |
| `command`     | Ticket’s diagnostic command name                                   |
| `pending`     | Current committed `pendingQueue.length` before this ticket commits |
| `argsPreview` | Redacted or raw shallow preview                                    |
| `ticketId`    | Internal ticket identifier                                         |

> **Admission distinction**
>
> `command:start` means that a ticket and envelope were constructed. It does not prove that the connection accepted, committed, or wrote the command.

The `pending` value excludes:

* This uncommitted ticket.
* Commands retained only in the connection’s offline queue.
* Commands executing on another role client.

## **18.1 Event-order nuance for an already-aborted signal**

For a direct command whose signal is already aborted:

1. `ticket.configureTimeout()` aborts the ticket.
2. `command:abort` is emitted by the ticket hook.
3. The envelope is constructed.
4. `command:start` is emitted.
5. The abandoned envelope is submitted but cannot commit.

Thus a pre-aborted direct command can emit `command:abort` before `command:start`.

When automatic blocking-role routing applies, a pre-aborted signal normally rejects during pool acquisition instead, before the role client creates a command ticket.

---

# **19. Stage 8 — Transport Submission**

The client synchronously calls:

```js
receipt = this.connection.submit(envelope);
```

`RedisConnection.submit()` returns an admission receipt. It does not return a Promise.

## **19.1 Admission outcomes**

| Connection condition                             | Receipt or outcome                                   | Ticket delivery                                   | Caller result            |
| ------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------- | ------------------------ |
| Ready and accepted into online batch             | `accepted: true`, `status: 'accepted'`               | `admitted` unless already committed synchronously | Promise remains pending  |
| Not ready; offline queue accepts                 | `accepted: true`, `status: 'queued-offline'`         | `queued_offline`                                  | Promise remains pending  |
| Not ready; `failFastWhenOffline`                 | `accepted: false`, `status: 'rejected'`              | `not_admitted`                                    | Promise rejects          |
| Connection closing, closed, or destroyed         | Rejected receipt                                     | `not_admitted`                                    | Promise rejects          |
| Offline queue over limit, strategy `error`       | `status: 'dropped'`                                  | `not_admitted`                                    | Promise rejects          |
| Offline queue over limit, strategy `drop-newest` | `status: 'dropped'`                                  | `not_admitted`                                    | Incoming Promise rejects |
| Offline queue over limit, strategy `drop-oldest` | Older envelope is rejected; incoming can be accepted | Incoming `queued_offline`                         | Older caller rejects     |
| Already abandoned on a ready connection          | `status: 'expired'`                                  | Retains cancellation delivery                     | Already rejected caller  |
| Unexpected synchronous `submit()` throw          | Client wraps it as `REDIS_COMMAND_NOT_ADMITTED`      | `not_admitted`                                    | Promise rejects          |

## **19.2 Offline admission**

When the connection is not ready and offline queueing is permitted:

```txt
envelope.state = "offline"
ticket.state = "admitted"
ticket.delivery = "queued_offline"
```

The ticket is not added to `pendingQueue`.

Current transport defaults are:

| Option                 |          Default |
| ---------------------- | ---------------: |
| `failFastWhenOffline`  |          `false` |
| `maxOfflineQueue`      | `1000` envelopes |
| `maxOfflineQueueBytes` |         `64 MiB` |
| `offlineQueueStrategy` |          `error` |

The timeout timer remains active while the command waits offline.

## **19.3 Online admission**

A ready connection places the envelope into its online write batch.

When the batch does not need immediate flushing, the connection schedules flushing with:

```js
process.nextTick()
```

It can instead flush synchronously when configured byte or part thresholds are reached.

An online admission receipt means only that the envelope entered the write-batch structure. It has not necessarily entered `pendingQueue` or started writing.

---

# **20. Stage 9 — Commitment and Pending-Reply Ownership**

Immediately before the envelope’s first socket write, `RedisConnection` calls:

```js
envelope.commit()
```

The commit sequence is:

```txt
CommandEnvelope.commit()
        │
        ├─► reject commitment if expired/rejected/dropped
        ├─► expire if all tickets were abandoned
        ├─► envelope.state = "committed"
        ├─► set envelope.committedAt
        ├─► ticket.markCommitted()
        │       ├─► ticket.state = "committed"
        │       ├─► ticket.delivery = "committed"
        │       └─► set ticket.committedAt
        │
        └─► client onCommit callback
                ├─► pendingQueue.push(ticket)
                ├─► increment commandsSent
                ├─► update pending metrics
                └─► record command:committed
```

> **Critical invariant**
>
> A command ticket enters `pendingQueue` only after its envelope commits for socket writing.

Offline admission alone is not enough.

## **20.1 `commandsSent` metric semantics**

The client field named `commandsSent` increments on envelope commitment.

At that instant:

* The command has entered the reply FIFO.
* Its first `socket.write()` call has not yet necessarily completed.
* Redis has not necessarily received or executed it.

Treat this counter as committed commands, not as confirmed Redis executions.

---

# **21. Stage 10 — Socket Write States**

After commitment, the connection starts writing the envelope’s parts.

## **21.1 First write**

Before the first part is passed to `socket.write()`, the envelope calls:

```js
markWriteStarted()
```

The ticket becomes:

```txt
state = written
delivery = possibly_written
writtenAt = current time
```

The delivery is conservative: the command may be partially or fully written if a subsequent failure occurs.

## **21.2 Complete envelope write**

After every part has been handed to `socket.write()`:

```txt
envelope.state = written
ticket.delivery = written_reply_missing
```

The envelope releases its chunk references and diagnostic metadata.

> **Transport-boundary meaning**
>
> `written_reply_missing` means all encoded parts were accepted through calls to Node’s `socket.write()`. It does not prove that Redis processed the command.

## **21.3 Write batching**

The connection:

* Uses `socket.cork()` and `socket.uncork()` around a flush.
* Writes each Buffer part in order.
* Processes the current envelope entry before advancing to the next.
* Uses a configurable part budget per flush.
* Can pause on socket backpressure.
* Resumes after the socket’s `drain` event.

A flush can stop partway through an envelope because of:

* The flush-part budget.
* Socket backpressure.
* A write error.

That envelope retains its position before later batch entries.

## **21.4 Partial-write failure**

If writing fails after commitment:

* The command is already in the pending reply FIFO.
* The transport classifies the connection failure as potentially written.
* The client rejects committed pending tickets during disconnect processing.
* The error is ambiguous because Redis may have received some or all command bytes.

---

# **22. Stage 11 — Reply Settlement**

After bootstrap, parsed application frames are emitted by the connection as `response` data.

For each frame, the client first calls:

```js
const routed = this._demux.route(frame);
```

Only a frame routed as:

```txt
kind = reply
```

can consume a pending ticket.

## **22.1 Successful reply**

For a non-error reply:

```js
const outcome = ticket.resolveWire(
  routed.value,
  routed.attributes,
);
```

When the caller is still pending:

```txt
wireSettled = true
callerSettled = true
state = resolved
delivery = reply_received
```

The Promise resolves with:

```js
routed.value
```

No command-specific conversion is applied by `RawNodeRedis`.

## **22.2 Redis error reply**

When the routed value is an `Error`:

```js
ticket.rejectWire(routed.value, {
  delivery: 'reply_received',
  ambiguous: false,
});
```

The Promise rejects with the Redis reply error augmented by ticket metadata.

The parser’s current Redis error shape includes:

```txt
name = RedisReplyError
redis = true
code = first uppercase Redis error token, when recognized
```

The ticket can add:

```txt
command
ticketId
delivery = reply_received
ambiguous = false
retryClass
```

⚠️ **External Redis behavior:** the exact error message and server error token depend on the command, Redis version, configuration, and server state.

## **22.3 Redis errors are not connection `error` events**

A normal Redis error reply:

* Consumes exactly one pending ticket.
* Rejects that command’s Promise.
* Increments Redis-command error metrics.
* Does not destroy the socket by itself.
* Does not emit the client’s connection-level `error` event.

## **22.4 Push frames**

A frame routed as a push:

* Can be sent to tracking or Pub/Sub integration.
* Can emit a push-related client event.
* Does not shift `pendingQueue`.
* Does not settle a command Promise.

Push-frame and pending-underflow behavior is documented in detail in Chapter 5.

---

# **23. Ticket State and Delivery Matrix**

Ticket state and delivery classification are related but distinct.

| Dispatch point                              | Ticket state           | Delivery                | Caller settled? | Wire settled? |
| ------------------------------------------- | ---------------------- | ----------------------- | --------------: | ------------: |
| Ticket constructed                          | `created`              | `not_admitted`          |              No |            No |
| Retained offline                            | `admitted`             | `queued_offline`        |              No |            No |
| Accepted into online batch                  | `admitted`             | `admitted`              |              No |            No |
| Envelope committed                          | `committed`            | `committed`             |              No |            No |
| First write begins                          | `written`              | `possibly_written`      |              No |            No |
| All parts handed to socket                  | `written`              | `written_reply_missing` |              No |            No |
| Successful reply                            | `resolved`             | `reply_received`        |             Yes |           Yes |
| Redis or transport rejection                | `rejected`             | Stage-specific          |             Yes |           Yes |
| Timeout                                     | `timed_out`            | Current delivery stage  |             Yes |    Usually no |
| Abort                                       | `aborted`              | Current delivery stage  |             Yes |    Usually no |
| Successful reply after caller timeout/abort | `late_reply_discarded` | `reply_received`        |             Yes |           Yes |

A timeout or abort before commitment leaves no outstanding wire position. A timeout or abort after commitment leaves a tombstone until the eventual reply or a connection reset settles the wire side.

---

# **24. Delivery Semantics**

## **24.1 Executable delivery labels**

| Delivery                | Source-backed meaning                                                  | Redis execution certainty                    |
| ----------------------- | ---------------------------------------------------------------------- | -------------------------------------------- |
| `not_admitted`          | The command has not entered an accepted transport queue                | It was not written by this dispatch          |
| `queued_offline`        | Retained in the connection’s offline queue                             | It has not been written                      |
| `admitted`              | Accepted into the online write batch but not yet committed             | It has not begun writing                     |
| `committed`             | Entered the wire-reply FIFO immediately before write start             | The client treats later failure as ambiguous |
| `possibly_written`      | Write started, or transport loss means bytes may have reached Redis    | Unknown                                      |
| `written_reply_missing` | All envelope parts were handed to `socket.write()`; reply not consumed | Redis processing is still unconfirmed        |
| `not_written`           | Transport rejected or dropped the command before any socket write      | It was not written                           |
| `reply_received`        | A normal success or Redis error reply was consumed                     | Redis replied to this wire position          |

> **Code/comment coverage note**
>
> The base public error’s explanatory comment lists several primary retry-facing delivery values, but current executable ticket code also uses `admitted`, `committed`, and `written_reply_missing`. The table above follows executable behavior.

## **24.2 Ambiguity calculation**

For ticket timeouts and aborts:

```txt
ambiguous = committedAt > 0
```

For ticket-related error augmentation:

```txt
ambiguous =
  explicitly true
  or
  (committedAt > 0 and delivery !== "reply_received")
```

Consequently:

| Failure point                      | Typical ambiguity |
| ---------------------------------- | ----------------: |
| Shape, policy, or encoding failure |           `false` |
| Offline timeout                    |           `false` |
| Online-batch timeout before commit |           `false` |
| Timeout after commit               |            `true` |
| Abort after write start            |            `true` |
| Disconnect with committed commands |            `true` |
| Redis error reply                  |           `false` |

An ambiguous result means the client cannot determine from local transport state whether Redis executed the command.

It does not mean that execution definitely occurred.

---

# **25. Timeout and Abort Scenarios**

## **25.1 Signal already aborted before direct dispatch**

For a non-role-routed command:

1. The ticket is immediately marked aborted.
2. The caller Promise is rejected with `delivery: not_admitted`.
3. The ticket is considered abandoned.
4. The client still constructs the envelope and emits `command:start`.
5. On a ready connection, the envelope expires immediately without writing.
6. On a not-ready connection, the abandoned envelope can remain in the offline queue until that queue is flushed or rejected; it cannot commit or write.

## **25.2 Abort while queued offline**

```txt
ticket.state = admitted
ticket.delivery = queued_offline
committedAt = 0
```

The caller rejects with:

```txt
Code: REDIS_COMMAND_ABORTED
Delivery: queued_offline
Ambiguous: false
```

The envelope remains represented in the offline transport queue until flush or cleanup. On flush, abandonment prevents commitment and writing.

## **25.3 Timeout after online admission but before commit**

```txt
ticket.delivery = admitted
committedAt = 0
```

The caller rejects without ambiguity.

When the write batch reaches the envelope, commitment detects abandonment and skips it.

## **25.4 Timeout after commitment**

```txt
committedAt > 0
wireSettled = false
```

The caller rejects with:

```txt
Code: REDIS_COMMAND_TIMEOUT
Ambiguous: true
```

The ticket remains in `pendingQueue` so its eventual reply cannot be mistaken for the next command’s reply.

## **25.5 Timeout after complete write**

The error normally carries:

```txt
Delivery: written_reply_missing
Ambiguous: true
```

The command may have executed. The timeout does not send any cancellation command to Redis.

## **25.6 Abort after reply settlement**

Once the ticket settles and cleans up its signal listener, a later abort has no effect on that completed command.

## **25.7 No Redis cancellation**

`sendCommand()` does not implement:

* Command cancellation at the Redis server.
* Removal of committed command bytes from the socket.
* Automatic rollback.
* Automatic compensating commands.
* Automatic retry after timeout.

---

# **26. Error Augmentation**

`CommandTicket.augmentError()` can add or update:

| Field        | Source                                                                      |
| ------------ | --------------------------------------------------------------------------- |
| `name`       | Set to `RawNodeRedisError` only when the original name is absent or `Error` |
| `code`       | Preserved when present; otherwise command error fallback                    |
| `command`    | Ticket command when the error did not already have one                      |
| `ticketId`   | Current ticket ID                                                           |
| `delivery`   | Explicit stage or ticket’s current delivery                                 |
| `ambiguous`  | Explicit flag or committed-without-reply calculation                        |
| `retryClass` | Ticket metadata classification                                              |

The function mutates an existing Error object rather than always constructing a new exported error instance.

## **26.1 `retryClass` is descriptive**

Possible values are:

```txt
read
idempotent-write
non-idempotent-write
```

`retryClass` does not itself perform a retry and does not set the base error’s `retryable` field to true.

Application retry decisions must also account for:

* `delivery`.
* `ambiguous`.
* Command arguments and semantics.
* External Redis state.
* Whether repeating the operation is safe for the application.

---

# **27. Command Error Inventory**

| Error / Code                   | Class or runtime shape                                   | Trigger                                            | Delivery                                  | Result                  |
| ------------------------------ | -------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------- | ----------------------- |
| `REDIS_COMMAND_INVALID`        | Exported `RawNodeRedisError`                             | `args` is not a non-empty array                    | Not assigned or `not_admitted` by context | Rejected Promise        |
| `REDIS_COMMAND_DENIED`         | `RedisCommandPolicyError`                                | Dangerous command denied by policy                 | `not_admitted`                            | Rejected Promise        |
| `REDIS_COMMAND_ENCODE_FAILED`  | Exported `RawNodeRedisError`                             | Canonical encoder throws                           | `not_admitted`                            | Rejected Promise        |
| `REDIS_CLIENT_CLOSED`          | Exported `RawNodeRedisError`                             | Destroyed, closing, or fail-fast closed client     | `not_admitted`                            | Rejected Promise        |
| `REDIS_POOL_CLOSED`            | `RedisPoolError`                                         | Blocking pool is closed                            | Not a command ticket                      | Rejected Promise        |
| `REDIS_POOL_ABORTED`           | `RedisPoolError`                                         | Role acquisition signal aborts                     | Not a command ticket                      | Rejected Promise        |
| `REDIS_POOL_ACQUIRE_TIMEOUT`   | `RedisPoolError`                                         | Role acquisition times out                         | Not a command ticket                      | Rejected Promise        |
| `REDIS_POOL_WAITERS_EXCEEDED`  | `RedisPoolError`                                         | Blocking pool waiter limit reached                 | Not a command ticket                      | Rejected Promise        |
| `REDIS_POOL_CREATE_FAILED`     | `RedisPoolError`                                         | Role client creation or connection fails           | Not a command ticket                      | Rejected Promise        |
| `REDIS_NOT_READY`              | `RedisConnectionError`                                   | Offline fail-fast policy rejects admission         | `not_admitted`                            | Ticket Promise rejects  |
| `REDIS_CONNECTION_CLOSED`      | `RedisConnectionError`                                   | Connection cannot accept the envelope              | `not_admitted` or transport-specific      | Ticket Promise rejects  |
| `REDIS_OFFLINE_QUEUE_OVERFLOW` | `RedisConnectionError`                                   | Offline queue limit exceeded under `error`         | `not_admitted`                            | Ticket Promise rejects  |
| `REDIS_OFFLINE_QUEUE_DROPPED`  | `RedisConnectionError`                                   | `drop-newest` or displaced `drop-oldest` envelope  | `not_admitted` or `not_written`           | Ticket Promise rejects  |
| `REDIS_COMMAND_NOT_ADMITTED`   | Exported `RawNodeRedisError`                             | Unexpected synchronous `connection.submit()` throw | `not_admitted`                            | Ticket Promise rejects  |
| `REDIS_COMMAND_TIMEOUT`        | Native `Error` named `RawNodeRedisError`, then augmented | Ticket timer fires                                 | Current ticket delivery                   | Ticket Promise rejects  |
| `REDIS_COMMAND_ABORTED`        | Native `Error` named `RawNodeRedisError`, then augmented | Signal aborts ticket                               | Current ticket delivery                   | Ticket Promise rejects  |
| Redis server error code        | `RedisReplyError` or `RedisBlobError`, then augmented    | Redis sends an error reply                         | `reply_received`                          | Ticket Promise rejects  |
| Transport/disconnect error     | Usually `RedisConnectionError`, then augmented           | Connection is lost with pending tickets            | Usually `possibly_written`                | Pending Promise rejects |

## **27.1 Encoder-cause fields**

The original `RespEncoderError` can expose:

```txt
code
argumentIndex
command
length
limit
```

These fields remain available through `error.cause` on the top-level `REDIS_COMMAND_ENCODE_FAILED` error.

## **27.2 Early errors have no ticket ID**

The following stages happen before ticket creation:

* Invalid command shape.
* Policy denial.
* Encoding failure.
* Default fail-fast closed-state rejection.

Their errors do not receive a command-ticket ID.

Admission, timeout, abort, Redis-reply, and post-ticket transport errors can receive `ticketId`.

---

# **28. Command Events**

| Event               | Payload                                       | When it fires                                             | Listener-error behavior            | Notes                                                    |
| ------------------- | --------------------------------------------- | --------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------- |
| `command:start`     | `{ command, pending, argsPreview, ticketId }` | Ticket and envelope exist, immediately before submission  | Listener exceptions are suppressed | Does not prove admission                                 |
| `command:timeout`   | `{ command, error }`                          | A direct command ticket times out                         | Listener exceptions are suppressed | Error includes delivery and ambiguity                    |
| `command:abort`     | `{ command, error }`                          | A direct command ticket is aborted                        | Listener exceptions are suppressed | Can precede `command:start` for a pre-aborted signal     |
| `pending:empty`     | `{ pending: 0 }`                              | Reply shifting or pending rejection leaves the FIFO empty | Listener exceptions are suppressed | Can fire before the associated Promise continuation runs |
| `pending:underflow` | `{ error }`                                   | A normal reply arrives with no pending ticket             | Listener exceptions are suppressed | Detailed in Chapter 5                                    |

The client does not emit a public:

```txt
command:success
command:resolved
command:rejected
command:denied
command:committed
command:written
```

event from this path.

Several similarly named records exist in internal observability, but they are not EventEmitter events.

## **28.1 Safe-event semantics**

`_emitSafe()` obtains raw listeners and calls each inside `try/catch`.

A listener that throws does not interrupt:

* Policy or encoding.
* Transport submission.
* Ticket state changes.
* Reply handling.

When an external observability dispatcher is configured, the same event can also be forwarded as:

```txt
redis:<event>
```

Dispatcher failures are suppressed.

---

# **29. Internal Observability Records**

The direct command path records these internal observability names where applicable:

| Record                          | Stage                                                |
| ------------------------------- | ---------------------------------------------------- |
| `command:start`                 | Before transport submission                          |
| `command:committed`             | Ticket added to the reply FIFO                       |
| `command:rejected`              | Envelope rejected by admission or transport          |
| `command:expired-before-commit` | Timed-out or aborted envelope skipped before writing |
| `command:timeout`               | Caller timeout                                       |
| `command:abort`                 | Caller abort                                         |
| `command:error`                 | Redis error reply                                    |
| `command:late-reply`            | Successful reply after caller settlement             |

These records are available through the observability/diagnostics layer, not through direct return values from `sendCommand()`.

---

# **30. Command Preview Redaction**

The client computes:

```js
this._redactEvents =
  observability.redact !== false;
```

The default is therefore to redact previews.

This setting is taken from:

```txt
observability.redact
```

The normalized `security.redact` option is not consulted by the `sendCommand()` preview path.

## **30.1 Redacted command categories**

Current preview redaction includes:

| Command                                      | Redacted fields                              |
| -------------------------------------------- | -------------------------------------------- |
| `AUTH`                                       | All arguments after the command              |
| `HELLO ... AUTH ...`                         | Username/password positions following `AUTH` |
| `SET`, `SETEX`, `PSETEX`, `GETSET`, `APPEND` | Value argument                               |
| `PUBLISH`, `SPUBLISH`                        | Message argument                             |
| `MSET`, `MSETNX`                             | Alternating values                           |
| `HSET`, `HMSET`                              | Alternating field values                     |
| `XADD`                                       | Detected field-value positions               |
| `EVAL`, `EVAL_RO`                            | Lua source                                   |
| `FUNCTION LOAD`                              | Function library source                      |
| `CONFIG SET`                                 | Configuration value                          |

The redactor returns a shallow copy and does not modify the wire command.

## **30.2 Redaction is not universal**

Keys, channel names, command names, and unrecognized value positions can remain visible.

Setting:

```js
observability: {
  redact: false,
}
```

causes the command preview to become:

```js
args.slice()
```

That can expose credentials, values, Buffers, or custom objects to:

* `command:start` listeners.
* The configured event dispatcher.
* Ticket diagnostics while the command remains active.

## **30.3 Preview versus wire bytes**

Redaction affects only diagnostic preview data.

RawNode Redis sends the original encoded command bytes to Redis.

---

# **31. Redis Request/Reply Separation**

## **31.1 General `sendCommand()` behavior**

| Layer                  | Behavior                                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| RawNode Redis sends    | Every item in `args` encoded as a RESP bulk argument inside one command array                                   |
| Redis normally replies | ⚠️ **External Redis behavior:** command-specific simple string, bulk string, integer, aggregate, null, or error |
| RawNode Redis exposes  | Parsed reply value, or a rejected Promise for an error reply                                                    |

## **31.2 Common reply examples**

| Command intent                  | Redis normally replies                                             | RawNode Redis exposes by default                  |
| ------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------- |
| `PING`                          | ⚠️ Usually a simple-string `PONG`                                  | JavaScript string `"PONG"`                        |
| `SET key value`                 | ⚠️ Usually simple-string `OK`, or a command-option-specific result | Parsed string or other Redis-controlled reply     |
| `GET key`                       | ⚠️ Bulk value or null                                              | `Buffer` or `null`                                |
| `INCR key`                      | ⚠️ Integer                                                         | JavaScript number within the safe range           |
| Unknown command                 | ⚠️ Redis error reply                                               | Rejected Promise with augmented `RedisReplyError` |
| Command rejected by policy      | No Redis request                                                   | Local rejected Promise                            |
| Command abandoned before commit | No Redis request                                                   | Local timeout or abort rejection                  |

## **31.3 No reply wrapper**

A successful result is not wrapped with:

```txt
ticketId
delivery
command
attributes
duration
```

Those are internal or error/observability fields.

---

# **32. Example — Raw Command With Binary-Aware Reply Handling**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis connection error:', {
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand(
    ['SET', 'account:42:name', 'Ada'],
    { timeoutMs: 2_000 },
  );

  const reply = await redis.sendCommand(
    ['GET', 'account:42:name'],
    { timeoutMs: 2_000 },
  );

  const name = reply === null
    ? null
    : Buffer.isBuffer(reply)
      ? reply.toString('utf8')
      : String(reply);

  console.log(name);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Both command arrays are validated and policy-checked.
* Strings are encoded as UTF-8 bulk arguments.
* Each command creates its own ticket and envelope.
* The `GET` bulk reply is a Buffer under current parser defaults.
* Both operations use the main connection.
* Cleanup is awaited.

---

# **33. Example — Handling a Post-Write Timeout**

This example uses an empty blocking list to create a command whose Redis wait exceeds the local caller timeout.

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
  roles: {
    enabled: false,
  },
});

redis.on('error', (error) => {
  console.error('Redis connection error:', error);
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand(['DEL', 'docs:timeout:queue']);

  try {
    await redis.sendCommand(
      ['BLPOP', 'docs:timeout:queue', '5'],
      {
        timeoutMs: 100,
        dedicated: false,
      },
    );
  } catch (error) {
    console.error({
      code: error.code,
      delivery: error.delivery,
      ambiguous: error.ambiguous,
      retryClass: error.retryClass,
      ticketId: error.ticketId,
    });
  }
} finally {
  // The timed-out blocking command can still be active on the wire.
  await redis.close({
    drain: false,
    timeoutMs: 1_000,
  });
}
```

### **Likely error fields**

After the command is committed and written:

```txt
code = REDIS_COMMAND_TIMEOUT
delivery = written_reply_missing
ambiguous = true
```

⚠️ **External Redis behavior:** Redis can still complete the `BLPOP` after the caller’s Promise has rejected.

---

# **34. Example — Aborting an Offline Command Before Commitment**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis connection error:', error);
});

const controller = new AbortController();

try {
  const pending = redis.sendCommand(
    ['ECHO', 'this command will be abandoned before commit'],
    {
      signal: controller.signal,
    },
  );

  // The command is currently retained in the offline queue.
  controller.abort();

  try {
    await pending;
  } catch (error) {
    console.log({
      code: error.code,
      delivery: error.delivery,
      ambiguous: error.ambiguous,
    });
  }

  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  const pong = await redis.sendCommand(['PING']);
  console.log(pong);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

The aborted command normally rejects with:

```txt
code = REDIS_COMMAND_ABORTED
delivery = queued_offline
ambiguous = false
```

When the connection later flushes its offline queue, the abandoned envelope expires instead of writing the command.

---

# **35. Example — Strict Dangerous-Command Policy**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Redis connection error:', error);
});

try {
  await redis.sendCommand(['FLUSHDB']);
} catch (error) {
  console.log({
    name: error.name,
    code: error.code,
    command: error.command,
    delivery: error.delivery,
    details: error.details,
  });
} finally {
  await redis.close({
    drain: false,
  });
}
```

### **Behavior**

No Redis connection is required for the denial.

The command is rejected before encoding with:

```txt
name = RedisCommandPolicyError
code = REDIS_COMMAND_DENIED
command = FLUSHDB
delivery = not_admitted
```

The policy is a client-side control. Redis ACLs and server authorization remain external Redis behavior.

---

# **36. Example — Automatic Blocking-Role Routing**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  host: '127.0.0.1',
  port: 6379,
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error('Main Redis connection error:', error);
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });

  await redis.sendCommand(['DEL', 'docs:role:queue']);

  const result = await redis.sendCommand(
    ['BLPOP', 'docs:role:queue', '1'],
    {
      acquireTimeoutMs: 5_000,
      timeoutMs: 2_000,
    },
  );

  console.log(result);
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

With the enterprise profile:

1. Roles are enabled.
2. `BLPOP` is classified as blocking.
3. The client lazily creates or reuses the blocking pool.
4. A duplicate role client is acquired and connected.
5. The role client encodes and dispatches `BLPOP`.
6. The lease is released after the command settles.

⚠️ **External Redis behavior:** when the list remains empty for one second, Redis normally returns a null result.

---

# **37. Example — Inspecting Delivery Fields Without Automatic Retry**

```js
try {
  const value = await redis.sendCommand(
    ['INCR', 'orders:sequence'],
    {
      timeoutMs: 1_000,
    },
  );

  console.log(value);
} catch (error) {
  console.error({
    code: error.code,
    command: error.command,
    ticketId: error.ticketId,
    delivery: error.delivery,
    ambiguous: error.ambiguous,
    retryClass: error.retryClass,
  });

  if (error.ambiguous) {
    // The current command path does not retry automatically.
    // Application-specific reconciliation is required.
  }
}
```

`INCR` is statically classified as:

```txt
retryClass = non-idempotent-write
```

That classification is attached to ticket-related errors but does not authorize or execute a retry.

---

# **38. Concurrency and Resource Characteristics**

## **38.1 Concurrent calls preserve connection-local order**

Multiple direct calls can create tickets concurrently from the application’s perspective.

Their wire order is determined by envelope admission and commitment on the same `RedisConnection`.

Normal replies are consumed in that commitment order.

## **38.2 Offline commands do not reserve reply positions**

An offline envelope does not enter `pendingQueue` until it is later committed.

This prevents a command that has not reached the socket stream from consuming another command’s reply.

## **38.3 The committed pending queue is not admission-bounded**

`maxPendingCommands` is used by current health reporting. It is not passed to `WireReplyQueue` as a maximum length.

Large numbers of committed commands can therefore retain:

* Tickets.
* Promise state.
* Command metadata.
* Queue nodes.
* Timeout state.
* Potential tombstones.

## **38.4 Offline queue memory is separately bounded**

Commands waiting before readiness are bounded by:

```txt
maxOfflineQueue
maxOfflineQueueBytes
offlineQueueStrategy
```

These limits apply to encoded envelope bytes, not to the committed pending queue.

## **38.5 Encoding is synchronous**

Command policy evaluation and direct command encoding occur synchronously on the calling thread.

Large strings, unusual value coercion, or very large argument arrays can consume event-loop time before a Promise is returned.

There is no worker-thread command encoder in this path.

## **38.6 Blocking-role encoding is deferred**

When automatic role routing applies, the outer client validates and classifies the command, then waits for pool acquisition.

The role client later repeats validation and performs encoding.

Do not mutate the command array during that wait.

## **38.7 No implicit serialization beyond encoder conversion**

Objects are not JSON-serialized. Buffers are not copied merely to protect them from mutation. Commands are not cloned deeply.

## **38.8 No benchmark result is established**

> No benchmark result is established by this module. Measure throughput, latency, allocations, socket pressure, worker saturation, and event-loop delay in the deployment environment.

---

# **39. Confirmed Limitations and Edge Cases**

## **39.1 Command timeout is not command cancellation**

A timeout rejects the caller. It does not remove already committed bytes from the socket or issue a cancellation command to Redis.

## **39.2 `atomic: true` is not Redis atomic execution**

It describes the envelope as one transport-admission unit. It does not provide transaction rollback or all-or-nothing network delivery.

## **39.3 Policy metadata is static**

Most classifications depend only on the command name. Argument-dependent command semantics are not fully modeled.

Only blocking `XREAD`/`XREADGROUP` and recognized dangerous subcommands receive current argument-sensitive handling.

## **39.4 The command policy is not a server authorization boundary**

It is a local pre-dispatch guard. Redis ACLs and server permissions remain external behavior.

## **39.5 Unknown commands are allowed**

Unknown commands are classified as non-idempotent writes unless another set matches them. The current dangerous-command policy does not deny them merely because they are unknown.

## **39.6 Connection-scoped commands are not automatically isolated**

Raw `AUTH`, `SELECT`, `CLIENT`, `MULTI`, `SUBSCRIBE`, `MONITOR`, `QUIT`, and other connection-scoped commands can be sent through the main path.

The metadata field does not enforce a separate client.

## **39.7 Binary command names need care**

Use strings or Buffers for command tokens. Non-Buffer typed arrays are not decoded the same way by policy metadata and the encoder.

## **39.8 Submitted binary data must remain immutable**

Buffers and binary views can be retained until a later offline flush or write batch. Mutation after submission can change transmitted bytes.

## **39.9 `commandName` does not change the wire command**

It only changes diagnostic identity. Misusing it can make logs and errors misleading.

## **39.10 `command:start` is not admission confirmation**

It is emitted before `RedisConnection.submit()`.

## **39.11 Timeout does not include blocking-pool acquisition**

For automatically role-routed commands, `acquireTimeoutMs` and `timeoutMs` govern separate stages.

## **39.12 Role-client command events are not forwarded to the parent**

The executing duplicate owns its command ticket, metrics, and EventEmitter command events.

## **39.13 RESP3 attributes are not exposed in the success result**

They are stored on the internal ticket while the caller receives only the reply value.

## **39.14 Bulk replies are Buffers by default**

Application code that expects text must decode Buffers or configure the parser to return strings.

## **39.15 Early errors have no delivery ticket**

Shape, policy, and encoding failures occur before ticket creation and therefore have no `ticketId` or ticket-derived `retryClass`.

## **39.16 `failFastWhenClosed` is evaluated after encoding**

A closed client can still perform shape checks, policy checks, and encoding before returning the closed-client rejection.

## **39.17 No command-success event exists**

Success is communicated through the returned Promise and observability metrics/records, not a public `command:success` event.

## **39.18 No automatic retry is implemented**

The metadata and error fields provide classification. `sendCommand()` itself performs no retry loop.

---

# **40. Chapter Summary**

The current command path is:

```txt
validate
    │
policy
    │
optional blocking-role routing
    │
encode to Buffer[]
    │
create ticket
    │
configure timeout and abort
    │
create envelope
    │
submit to RedisConnection
    │
offline or online admission
    │
commit immediately before write
    │
insert ticket into reply FIFO
    │
write command parts
    │
consume matching normal reply
    │
resolve or reject caller Promise
```

Its core invariants are:

```txt
Policy and encoding happen before transport admission.

Offline commands do not enter the pending-reply FIFO.

Only committed tickets reserve reply positions.

Write commitment and Redis execution are not equivalent.

Timeout before commit prevents writing.

Timeout after commit can be ambiguous.

Committed timed-out tickets remain wire-owned until their replies are consumed.

Push frames do not consume command tickets.

Redis error replies reject one command Promise without becoming connection errors.

Static retryClass metadata does not cause an automatic retry.
```

`sendCommand()` is therefore both a raw Redis API and the central lifecycle boundary that generated methods, publishing paths, managers, and higher-level client features build upon.

Reply: “Begin Chapter 5” to continue.
