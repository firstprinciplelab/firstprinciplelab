# **RawNode Redis — `src/redis/client.js` Documentation**

## **CHAPTER 16 — Security, Command Policy, Redaction, and Runtime Compatibility**

## *(Production-Grade, Enterprise-Level Documentation)*

> **Documentation basis**
>
> Target: `src/redis/client.js`
> Supporting current modules: `src/redis/commands/metadata.js`, `src/redis/security/redaction.js`, `src/redis/config/options.js`, `src/redis/core/connection.js`, `src/redis/core/encoders.js`, `src/redis/utils/encoders.js`, `src/redis/core/parser.js`, `src/redis/core/pubsub.js`, `src/redis/protocol/ProtocolDemultiplexer.js`, `src/redis/dispatch/CommandTicket.js`, `src/redis/public/errors.js`, `src/redis/features/functions/FunctionManager.js`, `src/redis/skins/fluent/transaction.js`, `src/redis/index.js`, `package.json`, `tsconfig.types.json`
> Source status: Current source verified for this chapter.

# **1. Chapter Overview**

`RawNodeRedis` includes source-defined security guardrails for command classification, dangerous-command denial, command-preview redaction, bounded protocol processing, TLS configuration, password transport policy, and structured delivery errors.

These mechanisms have deliberately limited scopes:

* The command policy checks a fixed list of dangerous commands and subcommands.
* Redaction protects selected command previews and selected diagnostic error records.
* TLS and authentication are applied by the connection bootstrap when configured.
* Redis ACL authorization remains server-controlled.
* Timeouts do not cancel commands already admitted or written.
* Namespaces, codecs, tracking caches, transactions, scripts, and primitives are not security sandboxes.

The local command policy is therefore an application guardrail—not a replacement for Redis ACLs, isolated credentials, network security, or validation of untrusted application input.

---

# **2. What Security Problems Does `client.js` Solve?**

## **2.1 Challenge 1 — Raw Redis commands can perform destructive operations**

`sendCommand()` accepts a caller-supplied command array:

```js
await redis.sendCommand([
  'GET',
  'account:42',
]);
```

The same API can express destructive or administrative commands.

Before normal command encoding and transport admission, `RawNodeRedis` calls:

```js
assertCommandAllowed(
  args,
  this.options.commandPolicy || {},
);
```

The active policy can deny a source-defined set of dangerous commands before they enter the transport.

## **2.2 Challenge 2 — Diagnostics can accidentally retain command values**

Command events and ticket metadata can contain argument previews.

The client uses:

```js
redactRedisCommand(args)
```

by default when preparing direct-command and pipeline previews.

It also uses:

```js
redactError(error)
```

for selected flight-recorder entries.

## **2.3 Challenge 3 — Password authentication can be configured without encryption**

Redis authentication proves identity to Redis, but it does not itself encrypt the network connection.

The optional security policy:

```js
security: {
  requireTlsForPassword: true,
}
```

rejects constructor configuration that contains a password without either:

* TLS configuration.
* A Unix-domain socket path.

The setting is disabled by default.

## **2.4 Challenge 4 — Untrusted or malformed protocol data can consume resources**

The canonical encoder and parser enforce limits for:

* Arguments per command.
* Commands per pipeline.
* Bulk-value size.
* Total command size.
* Buffered reply data.
* Reply size.
* Aggregate length.
* RESP nesting depth.
* Line length.

These controls limit specific encoding and parsing resources. They do not impose an application-wide memory or concurrency limit.

## **2.5 Challenge 5 — Caller timeouts can obscure whether a mutation executed**

A command can time out after commitment to the wire-reply FIFO.

The resulting error can include:

```txt
delivery
ambiguous
retryClass
ticketId
```

These fields help distinguish:

```txt
not admitted
not written
possibly written
Redis reply received
```

They do not prove that retrying is safe.

## **2.6 Challenge 6 — Redis data and messages can be untrusted**

The client can receive untrusted values through:

* Normal command replies.
* Pub/Sub messages.
* RESP3 push frames.
* Client-tracking invalidations.
* Stream entries.
* JSON payloads.
* Redis Function and Lua results.

The client parses or routes those values. It does not provide application schema validation or authorization.

---

# **3. Security Mental Model**

```txt
Application input
      │
      ├─ endpoint / credentials / TLS options
      │        │
      │        ▼
      │   normalizeRedisOptions()
      │        ├─ URL parsing
      │        ├─ prototype-key filtering during deep merge
      │        └─ optional password/TLS policy
      │
      └─ Redis command array
               │
               ▼
       assertCommandAllowed()
               │
               ├─ recognized dangerous?
               │       ├─ deny ─► rejected Promise
               │       └─ allow
               │
               ▼
       redactRedisCommand()
       for selected diagnostics
               │
               ▼
       encodeCommandParts()
               │
               ▼
      CommandTicket / envelope
               │
               ▼
       RedisConnection transport
               │
          TCP or TLS
               │
               ▼
          Redis server
               │
               ├─ ACL and authentication
               ├─ command semantics
               └─ server-side execution
```

Several client-owned paths do not enter through `assertCommandAllowed()`:

```txt
RedisConnection bootstrap commands
dedicated publisher writes
Pub/Sub subscription writes
low-level connection.write()/submit()
```

The command policy must not be treated as the sole security boundary around a Redis deployment.

---

# **4. Security Controls and Their Boundaries**

| Control                          | Source-backed purpose                                      | Scope                                              | Does not provide                                                |
| -------------------------------- | ---------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `commandPolicy`                  | Deny recognized dangerous commands before normal admission | Direct commands and explicitly validated pipelines | Redis authorization, key restrictions, a general allowlist      |
| `observability.redact`           | Redact selected command preview arguments                  | Direct command and pipeline preview generation     | Universal secret detection                                      |
| `redactError()`                  | Remove AUTH-like tokens from selected diagnostic messages  | Selected flight-recorder paths                     | Redaction of every emitted or thrown Error                      |
| `security.requireTlsForPassword` | Reject configured password authentication over non-TLS TCP | Normalized `options.password` at construction      | Protection for later raw `AUTH` or custom bootstrap credentials |
| TLS configuration                | Use Node.js `tls.connect()`                                | Redis connections inheriting TLS options           | Proof of correct trust-store or certificate configuration       |
| Encoder limits                   | Bound individual encoded commands and pipelines            | Canonical encoder calls                            | Total process memory or pending-command concurrency             |
| Parser limits                    | Bound buffered and parsed RESP data                        | Each `RedisConnection` parser                      | Validation of application payload meaning                       |
| Offline queue limits             | Bound disconnected transport retention                     | Each connection’s offline envelope queue           | Bound on committed pending replies                              |
| Tombstone limits                 | Detect excessive timed-out committed positions             | Main pending-reply FIFO                            | Cancellation of commands already sent                           |
| Redis ACL                        | ⚠️ External Redis behavior                                 | Server-side authorization                          | Client-side input validation                                    |

---

# **5. Command-Policy Configuration**

The command policy is normalized before the client constructs its connection and command path.

## **5.1 Profile defaults**

| Profile      | `commandPolicy.mode` | `commandPolicy.dangerous` | `commandPolicy.unknownClusterKeys` |
| ------------ | -------------------- | ------------------------- | ---------------------------------- |
| `compat`     | `compat`             | `allow`                   | `fallback`                         |
| `enterprise` | `strict`             | `deny`                    | `reject`                           |

The base standalone `RawNodeRedis` command-policy function consumes:

```txt
mode
dangerous
```

`unknownClusterKeys` belongs to topology/key-spec behavior and is not read by the base standalone policy check.

## **5.2 Effective dangerous-policy calculation**

The executable rule is:

```js
const dangerousPolicy =
  policy.dangerous ||
  (policy.mode === 'strict' ? 'deny' : 'allow');
```

A dangerous command is admitted only when:

```js
dangerousPolicy === 'allow'
```

The comparison is case-sensitive.

| Effective value                         | Recognized dangerous command |
| --------------------------------------- | ---------------------------- |
| Exact string `allow`                    | Allowed                      |
| `deny`                                  | Denied                       |
| Any other truthy value                  | Denied                       |
| Falsy value with exact `mode: 'strict'` | Denied                       |
| Falsy value with another mode           | Allowed                      |

> **Configuration guidance**
>
> Use the exact lower-case strings `allow` or `deny`. The current code does not normalize or validate arbitrary `dangerous` values.

## **5.3 Strict mode is intentionally narrow**

`mode: 'strict'` does **not** mean:

* Only known commands are allowed.
* Only read-only commands are allowed.
* Connection-scoped commands are denied.
* Arguments use strict encoder types.
* Redis keys are restricted.
* Redis ACLs are enforced locally.
* Scripts and Functions are blocked.
* Unknown commands are rejected.

Its current executable effect is the fallback selection of `dangerous: 'deny'` when no truthy `dangerous` value exists.

Because the enterprise profile already supplies:

```js
dangerous: 'deny'
```

that explicit profile field is normally the operative setting.

---

# **6. Commands Classified as Dangerous**

## **6.1 Entire command families**

The following command names are classified as dangerous regardless of subcommand or arguments:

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

Under the enterprise profile, all `ACL` commands are denied locally—including ACL operations that might otherwise be read-oriented.

## **6.2 Dangerous subcommands**

| Command    | Denied subcommands under the strict policy                    |
| ---------- | ------------------------------------------------------------- |
| `CONFIG`   | `SET`, `REWRITE`, `RESETSTAT`                                 |
| `SCRIPT`   | `FLUSH`, `KILL`                                               |
| `FUNCTION` | `FLUSH`, `DELETE`, `RESTORE`, `KILL`                          |
| `CLUSTER`  | `RESET`, `FAILOVER`, `FORGET`, `MEET`, `REPLICATE`, `SETSLOT` |

Other subcommands of these command families are not marked dangerous by this classifier.

Examples that remain locally allowed under the strict policy include:

```txt
CONFIG GET
SCRIPT LOAD
SCRIPT EXISTS
FUNCTION LOAD
FUNCTION LIST
CLUSTER SLOTS
```

Whether Redis accepts any command remains ⚠️ **external Redis behavior**.

## **6.3 Commands not classified as dangerous**

The current dangerous-command policy does not deny commands merely because they can mutate Redis.

For example, these are not in the dangerous set:

```txt
SET
DEL
EVAL
EVALSHA
FCALL
PUBLISH
SPUBLISH
MONITOR
AUTH
SELECT
CLIENT
READONLY
READWRITE
SUBSCRIBE
```

Many of these can change data or connection state.

The policy is designed to deny a narrow administrative set. It is not a write-prevention policy.

---

# **7. Command Metadata Is Classification, Not Authorization**

For each command, `getCommandMetadata()` calculates:

```txt
name
readOnly
write
blocking
dangerous
connectionScoped
idempotent
nonIdempotent
retryClass
```

## **7.1 Retry classes**

| Classification         | `retryClass`           |
| ---------------------- | ---------------------- |
| Read-only command      | `read`                 |
| Known idempotent write | `idempotent-write`     |
| Other command          | `non-idempotent-write` |

The metadata can later be attached to a ticket error as:

```js
error.retryClass
```

The base client does not automatically retry a timed-out or disconnected command based on this field.

## **7.2 Connection-scoped commands**

The current metadata set includes:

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

`connectionScoped: true` is metadata only.

`sendCommand()` does not reject a command because it is connection-scoped and does not automatically destroy the connection afterward.

> **Operational consequence**
>
> Raw connection-scoped commands can leave a shared main or pooled connection in altered state. Use the corresponding higher-level API where one exists, or use a dedicated lease and destroy that lease after connection-state mutation.

## **7.3 Unknown commands**

An unrecognized command:

* Is not automatically dangerous.
* Is not classified as read-only.
* Is classified with `retryClass: 'non-idempotent-write'`.
* Is allowed by the current strict policy unless its name or recognized subcommand matches a dangerous rule.

The classifier does not query Redis’s `COMMAND` metadata.

---

# **8. Policy Enforcement Sequence**

## **8.1 Direct `sendCommand()`**

```txt
sendCommand(args, options)
        │
        ▼
normalize diagnostic command name
        │
        ▼
require a non-empty command array
        │
        ▼
assertCommandAllowed(args, commandPolicy)
        │
        ├─ denied ─► Promise rejection
        │
        ▼
optional blocking-role routing
        │
        ▼
encodeCommandParts(args)
        │
        ▼
ticket and envelope admission
```

The policy check occurs:

* Before automatic blocking-role acquisition.
* Before RESP encoding.
* Before offline or online admission.
* Before a command ticket is created.
* Before `command:start` is emitted.

## **8.2 Denial error**

A denied command produces:

```txt
Class: RedisCommandPolicyError
Code: REDIS_COMMAND_DENIED
Delivery: not_admitted
```

The exact message is:

```txt
Redis command <COMMAND> is denied by the active command policy.
```

The error also contains:

```js
details: {
  policy: dangerousPolicy,
}
```

`sendCommand()` catches the synchronous policy error and returns a rejected Promise.

```js
try {
  await redis.sendCommand([
    'FLUSHALL',
  ]);
} catch (error) {
  console.error({
    code: error.code,
    delivery: error.delivery,
  });
}
```

Under the enterprise profile, the output fields are:

```txt
code = REDIS_COMMAND_DENIED
delivery = not_admitted
```

No Redis connection is required for this local denial.

## **8.3 Direct-denial observability**

The direct `sendCommand()` path:

* Increments `deniedCommands`.
* Increments the labeled `denied_commands_total` metric.
* Records `command:denied`.
* Does not create a ticket.
* Does not emit `command:start`.

Pipeline policy denial does not currently update the same direct-command denial counters.

---

# **9. Policy Coverage by API**

| API or path                                |          Policy applied? | Enforcement timing                              | Notes                                                     |
| ------------------------------------------ | -----------------------: | ----------------------------------------------- | --------------------------------------------------------- |
| `sendCommand()`                            |                      Yes | Before encoding and admission                   | Primary guarded raw-command path                          |
| Generated simple methods                   |                      Yes | Through `sendCommand()`                         | Includes generated `get()`, `set()`, `call()`, and others |
| `commandRaw()`                             |                      Yes | Through `sendCommand()`                         | Raw array remains policy-checked                          |
| `spublish()`                               |                      Yes | Through `sendCommand()`                         | `SPUBLISH` is not classified as dangerous                 |
| Direct `pipeline([...])`                   |                      Yes | Every command before encoding                   | One denial prevents all pipeline admission                |
| Fluent pipeline `exec()`                   |                      Yes | Every captured command before encoding          | Same all-before-admission check                           |
| `KeyMutationChain` command execution       |                      Yes | Through the client command path                 | Chain validation is additional, not a policy replacement  |
| Script-manager commands                    |            Generally yes | Through `sendCommand()` or `sendCommandToKey()` | `SCRIPT FLUSH` and `SCRIPT KILL` can be denied            |
| Function-manager commands                  |            Generally yes | Through `sendCommand()` or `sendCommandToKey()` | Destructive Function subcommands can be denied            |
| Stream-manager commands                    |            Generally yes | Through `sendCommand()`                         | Redis Stream writes are not classified as dangerous       |
| Primitive scripts and idempotency commands |            Generally yes | Through scripts and normal command calls        | Their mutations remain allowed                            |
| Tracking-cache Redis reads                 |                      Yes | Through pipeline or `sendCommand()`             | `CLIENT CACHING YES` is not dangerous                     |
| `quit()`                                   |                      Yes | Uses `sendCommand(['QUIT'])`                    | `QUIT` is connection-scoped but not dangerous             |
| `publish()`                                | No explicit policy check | Calls internal encoded-command path directly    | `PUBLISH` is not dangerous under current metadata         |
| `publishFast()`                            |                       No | Direct publisher `write()`                      | Ticketless and policy-independent                         |
| Pub/Sub subscribe/unsubscribe writes       |                       No | Direct `RedisConnection.write()`                | Manager-owned subscriber connection                       |
| Main connection bootstrap                  |                       No | Connection writes encoded commands directly     | Includes authentication and custom bootstrap              |
| Publisher/subscriber bootstrap             |                       No | Connection-owned bootstrap                      | Inherits applicable client options                        |
| Direct `connection.submit()` / `write()`   |                       No | Low-level transport path                        | Visible but not the guarded high-level API                |
| Internal `_sendEncoded()`                  |                       No | Internal ticket/envelope path                   | 🔒 Internal / unstable                                    |

> **Policy boundary**
>
> Any code with access to the low-level `connection` property can bypass the high-level command policy. The policy is not an isolation mechanism against code already trusted with the complete client object.

---

# **10. Pipeline Policy Behavior**

A pipeline validates every command before encoding:

```txt
command 0 policy check
command 1 policy check
command 2 policy check
        │
        ├─ any denial/error
        │      └─► reject pipeline; submit nothing
        │
        ▼
encode complete pipeline
        │
        ▼
submit one envelope
```

This provides a useful local invariant:

> A policy denial discovered during direct pipeline validation prevents every command in that pipeline call from entering the transport.

This is an admission invariant, not Redis transaction atomicity.

---

# **11. Transaction Policy Timing**

`TransactionChain` stores queued commands locally. It does not call `assertCommandAllowed()` while commands are captured.

During `exec()`, it initiates command sends for:

```txt
MULTI
each queued command
EXEC
```

Each individual send then reaches `RawNodeRedis.sendCommand()` and receives its own policy check.

> **Policy Timing Boundary**
>
> Transactions do not perform the pipeline API’s all-commands-before-admission policy pass. A queued command can be denied only after `MULTI` and other transaction sends have already been initiated. The aggregated transaction Promise can reject while other transaction commands continue their transport lifecycle.
>
> Do not treat `TransactionChain` command capture as a preflight policy validator.

When a transaction uses an isolated role lease, execution failure marks the lease dirty under the chain’s default policy and can destroy that resource.

When role isolation is unavailable or disabled, the chain can use the shared main client. Local application code should queue only trusted command names.

---

# **12. Command-Policy Normalization Limitations**

## **12.1 Generic typed-array command tokens**

`commands/metadata.js` recognizes:

* Strings.
* Node.js `Buffer` command names.

It does not decode a generic `Uint8Array` or `ArrayBuffer` as a command token.

The canonical encoder does accept these binary forms and sends their bytes.

> **Code/Policy Mismatch**
>
> A command name supplied as a non-Buffer binary view can be encoded into valid Redis command bytes while the policy classifier sees a different JavaScript string representation. The dangerous-command classification can therefore fail to match the command actually sent.
>
> Use immutable JavaScript strings for command and subcommand names when the local command policy is part of the application’s safety model.

The same concern applies to recognized subcommand positions when a generic binary view is supplied instead of a string or Buffer.

## **12.2 Mutable Buffer command tokens**

Policy evaluation occurs before transport writing.

The encoder reuses caller-supplied Buffers rather than copying them.

If a Buffer containing a command name, subcommand, key, or value is modified after `sendCommand()` returns but before the envelope is written, the bytes sent can differ from the bytes inspected during policy evaluation.

Use strings for command and subcommand tokens and treat every binary command argument as immutable until its operation settles.

## **12.3 No argument-aware authorization**

The policy does not inspect:

* Key prefixes.
* Tenant ownership.
* Database selection.
* Payload size beyond encoder limits.
* Lua script content.
* Function-library content.
* Pub/Sub channel authorization.
* Stream names.
* Values or field names.
* Redis ACL categories.

Use Redis ACLs and application authorization for those controls.

---

# **13. Redaction Configuration**

## **13.1 Effective client setting**

`RawNodeRedis` calculates:

```js
this._redactEvents =
  options.observability?.redact !== false;
```

The effective default is therefore:

```txt
true
```

even though the profile’s observability object does not explicitly contain a `redact` field.

To disable command-preview redaction:

```js
const redis = new RawNodeRedis({
  observability: {
    redact: false,
  },
});
```

This exposes raw shallow argument copies in affected command previews.

## **13.2 `security.redact` mismatch**

Both normalized profiles contain:

```js
security: {
  redact: true,
}
```

The current `RawNodeRedis` implementation does not read:

```txt
options.security.redact
```

The command-preview switch is:

```txt
options.observability.redact
```

> **Code/Configuration Mismatch**
>
> `security.redact` is normalized but is not the setting used by `client.js` or `security/redaction.js` for command previews. Changing only `security.redact` has no current effect on client command redaction.

---

# **14. Command Redaction Rules**

`redactRedisCommand()` creates a shallow copy of the command array and applies command-specific substitutions.

The default replacement is:

```txt
[redacted]
```

## **14.1 Authentication commands**

| Command                                    | Redaction behavior                                 |
| ------------------------------------------ | -------------------------------------------------- |
| `AUTH ...`                                 | Replaces every argument after `AUTH`               |
| `HELLO ... AUTH <username> <password> ...` | Locates `AUTH` and replaces the next two positions |

Other `HELLO` arguments, including client names, remain visible.

## **14.2 Single-value commands**

The helper treats these as value commands:

```txt
SET
SETEX
PSETEX
GETSET
APPEND
PUBLISH
SPUBLISH
```

Its executable behavior replaces:

```js
args[2]
```

when that position exists.

This is correct for:

```txt
SET key value
GETSET key value
APPEND key value
PUBLISH channel payload
SPUBLISH channel payload
```

The `SETEX` and `PSETEX` mismatch is documented below.

## **14.3 Pair-oriented commands**

| Command          | Redacted positions                          |
| ---------------- | ------------------------------------------- |
| `MSET`, `MSETNX` | Every value position beginning at index `2` |
| `HSET`, `HMSET`  | Every value position beginning at index `3` |

Keys and hash field names remain visible.

## **14.4 Other recognized commands**

| Command         | Current redaction                                                          |
| --------------- | -------------------------------------------------------------------------- |
| `XADD`          | Attempts to replace alternating field values after limited option scanning |
| `EVAL`          | Replaces the Lua source at index `1` with `[lua]`                          |
| `EVAL_RO`       | Replaces the Lua source at index `1` with `[lua]`                          |
| `FUNCTION LOAD` | Replaces index `2` with `[function-library]`                               |
| `CONFIG SET`    | Replaces index `3`                                                         |

---

# **15. Where Command Redaction Is Applied**

| Surface                               | Redaction behavior                                           |
| ------------------------------------- | ------------------------------------------------------------ |
| Direct `sendCommand()` ticket preview | Controlled by `observability.redact`                         |
| Direct `command:start` event          | Receives the ticket’s selected preview                       |
| Direct command envelope metadata      | Uses the selected preview                                    |
| Pipeline ticket previews              | Controlled by `observability.redact`                         |
| Detailed pipeline success result      | Always calls `redactedCommandPreview()`                      |
| Fluent pipeline `commands()`          | Returns unredacted shallow copies                            |
| `publish()` main path                 | Payload preview is always hardcoded as `[redacted]`          |
| `publishFast()` `publish` event       | Does not include payload; includes channel and byte estimate |
| `spublish()`                          | Uses normal `sendCommand()` redaction                        |
| Transaction `commands()`              | Returns unredacted shallow copies                            |
| Transaction `preview()`               | Uses the transaction module’s separate redaction rules       |
| Key-chain preview                     | Uses the key-chain module’s separate redaction rules         |
| Connection bootstrap events           | Expose bootstrap command names, not full argument arrays     |
| Pub/Sub message events                | Deliver the actual message payload by design                 |

## **15.1 Shallow-copy behavior**

Command redaction copies the command array but does not deeply clone its entries.

Unredacted values such as:

* Buffer keys.
* Field names.
* Channel Buffers.
* Objects.
* Nested arrays.

remain shared references.

Mutating those values can also change what later inspection sees.

---

# **16. Redaction Gaps and Code Mismatches**

Redaction is intentionally selective and has current command-shape limitations.

## **16.1 `SETEX` and `PSETEX` values remain visible**

Redis command shape is normally:

```txt
SETEX key seconds value
PSETEX key milliseconds value
```

The helper replaces index `2`, which is the expiration value, while the actual stored value at index `3` remains unchanged.

> **Code/Redaction Mismatch**
>
> Default command preview redaction does not currently conceal the actual `SETEX` or `PSETEX` value.

Avoid placing sensitive data in command event or dispatcher pipelines that may inspect those previews.

## **16.2 `SCRIPT LOAD` source is not redacted**

A command shaped as:

```txt
SCRIPT LOAD <lua-source>
```

is not handled by the redaction helper.

ScriptManager load operations can therefore expose Lua source in a command preview.

The strict command policy allows `SCRIPT LOAD`; it denies only:

```txt
SCRIPT FLUSH
SCRIPT KILL
```

## **16.3 `FUNCTION LOAD REPLACE` can expose source**

The Function manager uses `REPLACE` by default:

```txt
FUNCTION LOAD REPLACE <function-library-source>
```

The redaction helper replaces index `2`.

With `REPLACE`, index `2` contains the token:

```txt
REPLACE
```

and the source remains at index `3`.

> **Code/Redaction Mismatch**
>
> Default Function-manager loads can leave the Function library source visible in command previews.

A `FUNCTION LOAD` command without `REPLACE` places source at index `2` and is redacted by the current helper.

## **16.4 Lua and Function arguments are not generally redacted**

For:

```txt
EVAL <lua> <numkeys> ... <arguments>
```

the Lua source is replaced, but script arguments remain visible.

The helper does not provide corresponding argument redaction for:

```txt
EVALSHA
EVALSHA_RO
FCALL
FCALL_RO
```

## **16.5 Unknown and module commands**

The helper has no generic Redis command specification.

Arguments for unknown commands, module commands, and newer commands remain unchanged unless they happen to match one of the current command-name rules.

## **16.6 XADD option parsing is limited**

The `XADD` redactor uses limited token scanning rather than a complete Redis command grammar.

With some option combinations, it can:

* Redact a non-value token.
* Fail to identify every intended value position.

Do not rely on command-preview redaction as the only protection for sensitive Stream fields.

## **16.7 Keys, channels, and field names remain visible**

The current helper generally leaves these visible:

```txt
Redis keys
Pub/Sub channel names
hash field names
stream field names
function names
script names
client names
database numbers
expiration values
```

Do not encode secrets into key names or channel names when diagnostics or events can leave the process.

---

# **17. Error Redaction**

`redactError()` returns a new reduced object:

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

Its message sanitizer replaces tokens matching an `AUTH` command-like pattern.

## **17.1 Where it is used**

Selected flight-recorder paths use `redactError()`, including:

```txt
connection:error
pending:underflow
command:error
command:rejected
pipeline:rejected
close:drain-failed
```

## **17.2 Where it is not automatically used**

The following can expose original Error objects:

```txt
client "error" listeners
disconnect event payloads
reconnecting event payloads
publisher:error
pool:error
Pub/Sub error events
Stream-manager events
returned Promise rejections
error.cause
custom dispatcher payloads for non-redacted events
```

`_emitSafe()` suppresses listener exceptions, but it does not automatically redact an event payload.

> **Operational rule**
>
> Treat emitted and rejected Error objects as potentially sensitive. Apply application-level log filtering rather than assuming every Error has passed through `redactError()`.

## **17.3 Redaction is not recursive**

`redactError()` does not inspect or preserve:

```txt
cause
details
node
slot
routeHistory
arbitrary custom properties
```

The original Error can still contain those fields.

---

# **18. Safe Configuration Inspection**

## **18.1 `client.options` contains normalized secrets**

The public `options` property contains the normalized configuration used to construct the client.

It can include:

```txt
password
username
raw URL
TLS key material
TLS PFX material
custom bootstrap commands
custom metadata
```

Do not log:

```js
redis.options
```

directly.

Manual duplicates and role clients inherit applicable credential-bearing options.

## **18.2 Package-public safe configuration helper**

The package exports:

```js
safeRedisOptions()
```

It creates a normalized copy and replaces these current fields:

| Field               | Safe replacement |
| ------------------- | ---------------- |
| `password`          | `[redacted]`     |
| `url`               | `[redacted-url]` |
| `tls.key`           | `[redacted]`     |
| `tls.pfx`           | `[redacted]`     |
| `sentinel.password` | `[redacted]`     |
| `sentinel.tls.key`  | `[redacted]`     |

Example:

```js
import {
  RawNodeRedis,
  safeRedisOptions,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: '127.0.0.1',
  password: 'application-supplied-secret',
  autoConnect: false,
  lazyConnect: true,
});

console.log(
  safeRedisOptions(redis.options),
);

await redis.close({
  drain: false,
});
```

## **18.3 Safe-option limitations**

`safeRedisOptions()` does not claim universal redaction.

Current fields not specifically replaced include:

```txt
username
TLS certificate and CA fields
sentinel TLS PFX
custom bootstrap command arguments
custom option extensions
arbitrary nested application metadata
```

Inspect application-specific extensions before exporting safe configuration outside a trusted operational boundary.

## **18.4 Raw URL retention**

When construction uses a Redis URL, normalized options can retain the original URL in:

```js
options.url
```

A URL can include credentials.

Use `safeRedisOptions()` before logging or serializing normalized configuration.

---

# **19. Prototype-Key Filtering During Configuration Merge**

`deepMerge()` ignores these object keys:

```txt
__proto__
prototype
constructor
```

This behavior applies recursively to plain-object merges performed by the configuration module.

Arrays are copied with:

```js
value.slice()
```

Only plain objects or null-prototype objects are recursively merged.

This protects the normal configuration merge from source keys commonly associated with prototype mutation.

It does not validate arbitrary objects later supplied as:

* Command arguments.
* JSON payloads.
* Codec values.
* Pub/Sub messages.
* Stream fields.
* User-defined metadata.

---

# **20. Endpoint and URL Security**

## **20.1 Supported endpoint forms**

The current normalizer accepts:

```txt
host and port options
Unix-domain socket paths
redis:// URLs
rediss:// URLs
redis+unix:// URLs
bracketed IPv6 addresses
```

Unsupported URL schemes reject with:

```txt
Class: RedisConfigurationError
Code: REDIS_URL_PROTOCOL_UNSUPPORTED
```

## **20.2 URL credentials**

For Redis URLs:

* Username is URI-decoded.
* Password is URI-decoded.
* The database can be selected from the URL path.
* `rediss://` enables TLS.
* `redis://` does not enable TLS.
* `redis+unix://` creates a socket path.

The package does not automatically read a password from an environment variable. Environment-variable handling belongs to the application.

## **20.3 Plain Redis URLs**

A URL beginning with:

```txt
redis://
```

uses the non-TLS connection path unless a separate TLS option changes it.

Password authentication over that transport is allowed by default.

---

# **21. TLS Configuration**

## **21.1 Enabling TLS**

TLS can be selected through:

```js
tls: true
```

or a TLS options object:

```js
tls: {
  enabled: true,
  // Other Node.js TLS options...
}
```

It is also enabled by:

```txt
rediss://
```

## **21.2 Server name calculation**

When TLS is enabled and `servername` is absent:

* A non-IP host becomes the default TLS server name.
* An IP address does not receive an automatic `servername`.

## **21.3 Connection implementation**

The transport uses:

```js
tls.connect({
  ...endpointOptions,
  ...tlsOptions,
});
```

The internal `enabled` flag is removed before the TLS options are passed to Node.js.

Certificate verification and trust behavior follow the supplied Node.js TLS options and Node’s TLS implementation.

`RawNodeRedis` does not add a separate certificate-pinning system.

## **21.4 TLS is not enabled by default**

Both client profiles default to non-TLS standalone connectivity unless the endpoint or options enable TLS.

---

# **22. Requiring TLS for Configured Passwords**

## **22.1 Option**

```js
security: {
  requireTlsForPassword: true,
}
```

When enabled, normalization rejects if all of these are true:

```txt
a truthy password is configured
TLS is not configured
no Unix-domain socket path is configured
```

The exact error is:

```txt
Class: RedisConfigurationError
Code: REDIS_TLS_REQUIRED
Message: Redis password authentication requires TLS under the active security policy.
```

## **22.2 Default**

Both profiles currently use:

```js
requireTlsForPassword: false
```

## **22.3 Source-valid configuration**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: 'redis.example.test',
  port: 6379,
  tls: true,
  username: 'service',
  password: 'application-supplied-secret',

  security: {
    requireTlsForPassword: true,
  },

  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', (error) => {
  console.error({
    code: error.code,
    message: error.message,
  });
});

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

## **22.4 Enforcement boundary**

The check examines normalized:

```js
options.password
```

It does not inspect credentials embedded in:

* `bootstrap.commands`.
* A later `sendCommand(['AUTH', ...])`.
* A direct low-level connection write.
* Application-defined scripts or Functions.

`requireTlsForPassword` is therefore a constructor-configuration guard, not a universal prohibition on sending credential-like values over plaintext.

---

# **23. Authentication and ACL Bootstrap**

## **23.1 RESP3 authentication**

When protocol 3 is configured and normal HELLO bootstrap is enabled, the connection constructs:

```txt
HELLO 3
[AUTH <username-or-default> <password>]
[SETNAME <client-name>]
```

Authentication is included only when a truthy password is configured.

When no username is supplied, the username sent with RESP3 HELLO authentication is:

```txt
default
```

## **23.2 RESP2 authentication**

When protocol 2 is used:

```txt
AUTH <password>
```

is sent when there is no username.

With both username and password:

```txt
AUTH <username> <password>
```

is sent.

## **23.3 Username without password**

A configured username alone does not cause an AUTH command to be sent by the current bootstrap.

## **23.4 Bootstrap failure**

Authentication is not marked optional.

A Redis authentication error causes bootstrap failure, emits a connection error, and destroys that connection’s socket.

The wrapped connection error uses:

```txt
Code: REDIS_BOOTSTRAP_FAILED
```

The exact Redis authentication message is ⚠️ **external Redis behavior**.

## **23.5 ACL capability field**

`client.capabilities().acl` is calculated as:

```js
!!options.username || !!options.password
```

It means credentials were configured.

It does not prove:

* Authentication succeeded.
* Redis ACLs are enabled.
* The authenticated identity has permission for a command.
* An ACL user exists.
* A username-only configuration was sent to Redis.

Server authorization remains ⚠️ **external Redis behavior**.

---

# **24. Bootstrap Commands and Policy Bypass**

The connection can send bootstrap commands for:

```txt
HELLO
AUTH
CLIENT SETNAME
SELECT
CLIENT SETINFO
READONLY
CLIENT TRACKING
custom bootstrap.commands
```

These commands are encoded and written directly by `RedisConnection`.

They do not pass through:

```js
RawNodeRedis.sendCommand()
```

and therefore do not pass through:

```js
assertCommandAllowed()
```

## **24.1 Custom bootstrap commands**

Caller-supplied items under:

```js
bootstrap: {
  commands: [
    // ...
  ],
}
```

can execute arbitrary Redis commands during connection bootstrap.

The strict command policy does not inspect them.

## **24.2 Connection multiplication**

The same top-level options can be inherited by:

* The main connection.
* A dedicated publisher connection.
* Pub/Sub subscriber connections.
* Duplicate clients.
* Role-pool clients.

A custom bootstrap command can therefore execute on more than one Redis connection as those resources are created.

## **24.3 Optional bootstrap commands**

A bootstrap command marked optional can be skipped when:

```txt
bootstrap.ignoreUnsupported !== false
```

and its error message matches conditions such as:

```txt
unknown command
unsupported
syntax error
wrong number of arguments
NOPERM
```

`CLIENT SETINFO` is optional.

Client tracking is optional unless:

```js
tracking: {
  required: true,
}
```

> **Authorization boundary**
>
> An optional bootstrap command rejected with `NOPERM` can be ignored under the default compatibility behavior. Configuration-derived capability flags can still report that the feature was configured. They are not proof that Redis accepted it.

Security-critical custom bootstrap commands should not be marked optional.

---

# **25. Publisher Security Boundaries**

## **25.1 Dedicated publisher credentials**

The dedicated publisher inherits the top-level connection configuration, including applicable:

```txt
endpoint
TLS
username
password
database
client bootstrap
custom bootstrap commands
```

It therefore performs its own authentication and bootstrap.

## **25.2 `CLIENT REPLY OFF`**

With the default dedicated publisher configuration, the connection writes:

```txt
CLIENT REPLY OFF
```

after its normal bootstrap.

The client does not wait for or expose an acknowledgement for that command.

## **25.3 Write-only mode**

When publisher write-only mode is enabled:

* Its parser is removed after bootstrap.
* Incoming data is counted and discarded rather than parsed.
* `publishFast()` creates no command ticket.
* Redis errors are not correlated to a specific publish call.

## **25.4 Main publishing versus fast publishing**

| Path                                 | Redis acknowledgement evidence |
| ------------------------------------ | ------------------------------ |
| Main `publish()`                     | Waits for a normal Redis reply |
| `publishFast()`                      | Immediate local boolean only   |
| `publish()` routed through publisher | Synthetic `-1`                 |

A local `true` from `publishFast()` proves neither Redis execution nor subscriber processing.

## **25.5 Policy behavior**

`publishFast()` and optimized `publish()` do not call the high-level command-policy function.

`PUBLISH` is not currently classified as dangerous, so the strict profile would not deny it through the ordinary command path either.

---

# **26. Pub/Sub Input Safety**

Pub/Sub payloads originate outside the local command caller and must be treated as untrusted.

The manager can expose them as:

* UTF-8 strings.
* Buffers.
* Parsed JSON values.
* Raw client events.
* Pattern-message arguments.
* Sharded-message arguments.

## **26.1 JSON parsing is not validation**

A successful JSON subscription parse establishes only syntactic JSON validity.

The manager does not enforce:

* Object schemas.
* Required fields.
* Type contracts.
* Authorization.
* Trusted origin.
* Maximum application nesting below the worker threshold.
* Safe use in HTML, commands, paths, or URLs.

## **26.2 Handler isolation**

Handler errors are reported through Pub/Sub events.

A configured handler timeout does not cancel the handler. The handler can continue executing and producing side effects after timeout reporting.

## **26.3 Client-level message events**

Raw Pub/Sub messages are emitted intentionally. They are not redacted.

Do not attach untrusted message values directly to logs or HTML output without application-level handling.

---

# **27. Client-Tracking Invalidation Safety**

RESP3 push frames classified as:

```txt
invalidate
```

are routed to:

```js
ClientTrackingCache.invalidate(keys)
```

and emitted as:

```txt
tracking:invalidate
```

The demultiplexer:

* Does not consume a normal command ticket for the push.
* Converts the push type to a string.
* Passes the supplied key list to the tracking cache.
* Suppresses callback exceptions.

The invalidation keys are protocol input from Redis.

They are used for local cache lookup and removal; they are not executed as commands.

Automatic tracking invalidation still depends on:

* A trusted Redis connection.
* Correct Redis tracking configuration.
* Redis server behavior.
* Application handling of same-client writes, especially with `NOLOOP`.

---

# **28. Raw Command Arguments and Encoding Safety**

## **28.1 Command arrays, not command strings**

`sendCommand()` requires a non-empty array.

```js
await redis.sendCommand([
  'SET',
  'account:42',
  'active',
]);
```

The encoder frames every element as a separate RESP bulk argument.

Whitespace inside one argument does not cause the encoder to split that value into additional Redis arguments.

## **28.2 Accepted argument conversions**

Under the canonical default encoder policy:

| JavaScript value | Encoded form           |
| ---------------- | ---------------------- |
| String           | UTF-8 bytes            |
| Buffer           | Existing bytes         |
| Finite number    | Decimal text           |
| BigInt           | Decimal text           |
| Boolean          | `true` or `false` text |
| `null`           | `null` text            |
| ArrayBuffer/view | Existing byte range    |
| Other value      | `String(value)`        |
| `undefined`      | Encoder error          |

The client does not enable the canonical encoder’s strict-type mode.

Objects can therefore become text such as:

```txt
[object Object]
```

They are not automatically JSON-serialized.

## **28.3 Undefined arguments**

An undefined argument causes the canonical encoder to report:

```txt
Code: RESP_ENCODER_UNDEFINED_ARGUMENT
Message: Redis command argument is undefined
```

`sendCommand()` wraps the encode failure as:

```txt
Code: REDIS_COMMAND_ENCODE_FAILED
Delivery: not_admitted
```

The original encoder error is retained as the cause.

## **28.4 Mutable binary arguments**

The encoder reuses Buffers and byte views where possible.

Do not modify them while the operation can still be:

```txt
queued offline
waiting in an online batch
being written
```

Example:

```js
const payload = Buffer.from('immutable-payload');

const pending = redis.sendCommand([
  'SET',
  'binary:key',
  payload,
]);

// Do not modify `payload` before settlement.
await pending;
```

For ticketless `publishFast()`, there is no per-message completion Promise. Treat submitted binary payloads as permanently immutable or pass a defensive copy.

---

# **29. Server-Side Code Execution**

## **29.1 Lua scripts**

The client exposes:

* Raw `EVAL` and `EVALSHA` through `sendCommand()`.
* `ScriptManager`.
* Script-backed primitives.
* Script-backed key-chain helpers.

The strict policy permits:

```txt
EVAL
EVALSHA
SCRIPT LOAD
```

It denies:

```txt
SCRIPT FLUSH
SCRIPT KILL
```

Lua source and arguments can mutate Redis state according to Redis script semantics.

The client does not inspect Lua source for safety.

## **29.2 Redis Functions**

The strict policy permits:

```txt
FUNCTION LOAD
FCALL
FCALL_RO
FUNCTION LIST
FUNCTION DUMP
```

It denies:

```txt
FUNCTION FLUSH
FUNCTION DELETE
FUNCTION RESTORE
FUNCTION KILL
```

Function-library source is application-supplied code executed by Redis.

The client validates local size and naming rules through `FunctionManager`, but it does not audit the library’s behavior.

## **29.3 Primitive helpers**

Locks, rate limits, and idempotency gates mutate Redis through scripts and commands.

They are not an authorization boundary and do not establish:

* Exactly-once execution.
* SQL-style rollback.
* Multi-node lock correctness.
* External fence enforcement.
* Protection from an untrusted Redis server.

---

# **30. Transactions, Delivery Ambiguity, and Retries**

## **30.1 Timeout is not cancellation**

When a ticket times out after commitment:

* The caller Promise rejects.
* The ticket remains in the pending FIFO as a tombstone.
* Redis can still execute the command.
* The eventual reply is consumed to preserve alignment.
* The error is marked ambiguous.

## **30.2 Relevant fields**

A command error can contain:

```txt
command
ticketId
delivery
ambiguous
retryClass
```

| `delivery`              | Security and retry meaning                                         |
| ----------------------- | ------------------------------------------------------------------ |
| `not_admitted`          | The command did not enter the connection admission path            |
| `queued_offline`        | Retained locally; no socket write has occurred yet                 |
| `not_written`           | Rejected before any socket write                                   |
| `possibly_written`      | Redis may have received some or all command bytes                  |
| `written_reply_missing` | Command bytes were handed to the transport; reply not yet received |
| `reply_received`        | Redis returned a reply or Redis error                              |

## **30.3 No automatic base-client replay**

The base `RawNodeRedis` command path does not automatically retry a failed command based on `retryClass`.

Application retry logic must account for:

* Command semantics.
* `delivery`.
* `ambiguous`.
* Idempotency.
* External side effects.

Do not automatically retry a non-idempotent mutation after an ambiguous timeout or disconnect.

## **30.4 Transactions do not provide rollback**

⚠️ **External Redis behavior:** Redis transactions do not provide SQL-style rollback for earlier successful operations when one queued operation returns an execution error.

A rejected local transaction Promise also does not prove that Redis performed no transaction work.

---

# **31. Namespaces and Codecs Are Not Security Boundaries**

## **31.1 Namespaces**

`RedisNamespaceClient` prefixes keys for calls made through that wrapper.

The underlying `RawNodeRedis` object remains accessible and can issue unprefixed commands.

A namespace does not enforce tenant authorization.

Its static key-spec table can also be incomplete for unknown or newer command grammars.

## **31.2 Codecs**

`RedisCodecClient` transforms values.

It does not validate whether decoded application data is trusted.

The built-in JSON codec recognizes tagged objects and can revive:

```txt
BigInt
Buffer
Date
Map
Set
```

Untrusted JSON containing recognized tag fields can trigger those conversions.

Validate decoded values before using them in security-sensitive operations.

---

# **32. Resource-Exhaustion Controls**

The current implementation includes several independent resource limits.

## **32.1 Outbound encoder limits**

| Limit                     |     Default |
| ------------------------- | ----------: |
| Arguments per command     | `1,000,000` |
| Commands per pipeline     | `1,000,000` |
| Bytes per bulk argument   |   `512 MiB` |
| Encoded bytes per command |     `1 GiB` |

`RawNodeRedis` calls the module-level encoder with its canonical defaults. It does not pass a per-client encoder configuration.

## **32.2 Inbound parser limits**

| Limit            |     Default |
| ---------------- | ----------: |
| Buffered input   |    `64 MiB` |
| One reply        |    `64 MiB` |
| One bulk string  |    `32 MiB` |
| Aggregate length | `1,000,000` |
| Line length      |     `1 MiB` |
| Nesting depth    |       `256` |

A fatal parser error can reset the parser and destroy the affected connection.

## **32.3 Connection and subsystem limits**

| Resource                             | Current default |
| ------------------------------------ | --------------: |
| Offline envelopes per connection     |         `1,000` |
| Offline encoded bytes per connection |        `64 MiB` |
| Pub/Sub handler concurrency          |            `64` |
| Pub/Sub handler backlog              |        `10,000` |
| Tracking-cache entries               |        `10,000` |
| Tracking-cache estimated bytes       |        `64 MiB` |
| JSON stringify in-flight jobs        |         `4,096` |
| Blocking-role resources              |            `16` |
| Transaction-role resources           |             `8` |

## **32.4 Unbounded committed pending queue**

The committed `WireReplyQueue` is not hard-bounded by:

```txt
maxPendingCommands
```

That option is used for health reporting.

Applications requiring a hard in-flight limit must impose one before invoking the client.

## **32.5 Limits are not complete heap accounting**

Several limits measure:

* Encoded bytes.
* Buffer lengths.
* Estimated cache bytes.
* Job counts.
* Envelope counts.

They do not fully measure:

* JavaScript object graphs.
* Promise overhead.
* Event listener retention.
* Parser backing-buffer retention.
* Worker structured-clone memory.
* Application references.

---

# **33. Event and Diagnostic Data Safety**

## **33.1 `_emitSafe()` behavior**

For client-originated safe events, `_emitSafe()`:

1. Retrieves direct listeners.
2. Invokes each listener inside `try/catch`.
3. Suppresses listener exceptions.
4. Optionally sends `redis:<event>` to the configured dispatcher.
5. Suppresses dispatcher failures.

This protects the client’s event path from listener exceptions.

It can also conceal listener failures unless the listener reports them separately.

Do not place authorization or other critical control flow solely inside a best-effort observability listener.

## **33.2 Pub/Sub event difference**

Many Pub/Sub manager events use ordinary `EventEmitter.emit()` on the parent client rather than `_emitSafe()`.

Listener exceptions on those events can propagate into Pub/Sub frame handling.

## **33.3 Context data is not redacted**

Values supplied through:

```js
runWithContext(context, handler)
```

can be copied into flight-recorder records.

Do not include credentials, tokens, or private payloads in observability context.

## **33.4 Metric labels**

The client’s labeled metrics normally use stable command names.

A caller-supplied:

```js
options.commandName
```

can become a metric label and diagnostic command identity.

Do not use keys, user identifiers, tokens, or request IDs as `commandName`.

## **33.5 Snapshots expose operational metadata**

Client snapshots can expose:

```txt
Redis endpoints
TLS Boolean
role-pool names and utilization
stream/group/consumer names
Function library metadata
command names
error codes and messages
queue sizes
```

They do not include the complete normalized options object, but they should still be treated as operationally sensitive.

---

# **34. Security-Relevant Errors**

| Error / Code                           | Origin                    | Trigger                                                           | Delivery                                            |
| -------------------------------------- | ------------------------- | ----------------------------------------------------------------- | --------------------------------------------------- |
| `REDIS_COMMAND_DENIED`                 | Command metadata/policy   | Recognized dangerous command is not explicitly allowed            | Rejected Promise; `not_admitted`                    |
| `REDIS_TLS_REQUIRED`                   | Option normalization      | Password configured while TLS is required but absent              | Synchronous constructor/configuration throw         |
| `REDIS_URL_PROTOCOL_UNSUPPORTED`       | URL parser                | Unsupported URL scheme                                            | Synchronous configuration throw                     |
| `REDIS_COMMAND_INVALID`                | Client                    | Empty or non-array command                                        | Rejected `sendCommand()` Promise                    |
| `REDIS_COMMAND_ENCODE_FAILED`          | Client                    | Canonical encoder rejects an argument or size                     | Rejected Promise; `not_admitted`                    |
| `RESP_ENCODER_UNDEFINED_ARGUMENT`      | Encoder cause             | Undefined command argument                                        | Wrapped by client                                   |
| `RESP_ENCODER_BULK_TOO_LARGE`          | Encoder cause             | Bulk argument exceeds encoder limit                               | Wrapped by client                                   |
| `RESP_ENCODER_COMMAND_TOO_LARGE`       | Encoder cause             | Encoded command exceeds limit                                     | Wrapped by client                                   |
| `REDIS_BOOTSTRAP_FAILED`               | Connection                | Required AUTH, HELLO, SELECT, tracking, or custom bootstrap fails | Error event and socket destruction                  |
| `REDIS_COMMAND_TIMEOUT`                | Ticket                    | Caller timeout expires                                            | Rejected Promise; can be ambiguous                  |
| `REDIS_COMMAND_ABORTED`                | Ticket or connection wait | Signal aborts operation                                           | Rejected Promise; can be ambiguous after commitment |
| `REDIS_TOMBSTONE_PRESSURE`             | Client                    | Tombstones exceed configured safety budget                        | Pending rejection and optional reconnect            |
| Redis `NOPERM` or authentication error | Redis                     | ACL denies a command or credentials fail                          | External Redis error or bootstrap failure           |

The exact Redis server message is external behavior and may vary by Redis version and command.

---

# **35. Runtime and Package Compatibility**

## **35.1 Node.js version**

The package metadata declares:

```json
{
  "engines": {
    "node": ">=20.0.0"
  }
}
```

The supported package runtime is therefore Node.js 20 or later.

## **35.2 ESM-only package surface**

The package declares:

```json
{
  "type": "module"
}
```

Its export entries provide:

```txt
import
types
```

targets and do not declare CommonJS `require` targets.

Use ESM imports.

## **35.3 Package-public imports**

`RawNodeRedis` and `RawNodeRedisError` are package-public named exports:

```js
import {
  RawNodeRedis,
  RawNodeRedisError,
} from 'rawnode-redis';
```

The client subpath exports `RawNodeRedis` as its default:

```js
import RawNodeRedis, {
  RawNodeRedisError,
} from 'rawnode-redis/client';
```

The package-root default export is the topology-neutral `createClient()` factory, not the `RawNodeRedis` class.

## **35.4 Zero external package dependencies**

Current package metadata contains no:

```txt
dependencies
optionalDependencies
peerDependencies
```

The runtime is built from Node.js built-ins and local package modules.

## **35.5 Direct client imports**

`src/redis/client.js` directly imports:

```txt
node:events
node:buffer
```

## **35.6 Effective built-in requirements**

Because `client.js` statically imports its constructed integrations, the complete client graph uses Node.js built-ins including:

| Built-in              | Current purpose                                              |
| --------------------- | ------------------------------------------------------------ |
| `node:events`         | Client, connection, pool, Pub/Sub, and Stream event emitters |
| `node:buffer`         | RESP encoding, parser values, binary commands                |
| `node:net`            | TCP and Unix-domain Redis connections; IP checks             |
| `node:tls`            | TLS Redis connections                                        |
| `node:worker_threads` | JSON stringify and Pub/Sub JSON parse workers                |
| `node:crypto`         | Script hashes, Function checksums, primitive tokens          |
| `node:os`             | Default worker-count calculation                             |
| `node:perf_hooks`     | Metrics and worker timing                                    |
| `node:async_hooks`    | AsyncLocalStorage observability context                      |

The runtime also uses:

```txt
process.nextTick()
queueMicrotask()
AbortSignal-compatible objects
timers
URL and import.meta.url
```

## **35.7 Browser compatibility**

`RawNodeRedis` is Node/server runtime code.

It depends on:

```txt
TCP/TLS sockets
Node Buffers
Node EventEmitter
worker_threads
Node cryptography
```

It is not a browser Redis client.

---

# **36. Protocol Compatibility**

## **36.1 Configured protocol**

Both profiles default to:

```txt
RESP2
```

The normalizer accepts:

```txt
2
3
RESP2
RESP3
resp2
resp3
```

## **36.2 RESP3 bootstrap**

Protocol 3 enables HELLO bootstrap:

```txt
HELLO 3
```

The connection can capture server fields from the HELLO reply, including:

```txt
server
version
proto
id
mode
role
```

The client does not use those fields as a general per-command feature gate.

## **36.3 Parser support**

The current parser includes RESP2 and RESP3 type handling.

Its default bulk-string result is a Buffer.

Applications can configure string returns through parser options, with the corresponding UTF-8 decoding cost.

## **36.4 Feature support remains server-dependent**

The client exposes methods for features such as:

```txt
RESP3
client tracking
Redis Functions
Streams
sharded Pub/Sub
WAITAOF
newer command families
```

The existence of a method or `capabilities()` field does not prove that the connected Redis server supports or authorizes it.

## **36.5 Optional compatibility bootstrap**

Optional bootstrap commands can be ignored for errors recognized as unsupported when:

```txt
bootstrap.ignoreUnsupported = true
```

This helps compatibility with Redis versions that do not implement optional metadata commands.

It can also conceal a `NOPERM` failure for optional features, so health and capability inspection must not be treated as proof of server acceptance.

---

# **37. Standalone, Cluster, and Sentinel Boundaries**

The base `RawNodeRedis` class reports:

```txt
standalone: true
cluster: false
sentinel: false
```

Its base implementation of:

```js
sendCommandToKey()
```

delegates to the normal standalone command path and performs no slot routing.

Cluster and Sentinel support are provided through separate package surfaces and topology-owning classes.

The security and compatibility behavior in this chapter applies to `src/redis/client.js` as the standalone orchestration base. Topology-specific redirection, discovery, node trust, and failover behavior belongs to those modules.

---

# **38. Explicit Resource Management Compatibility**

Several public-by-return resources implement:

```js
Symbol.asyncDispose
```

Examples include:

* Connection leases.
* Transaction chains.
* Subscription handles.
* Fenced lock leases.

The type-check configuration includes:

```txt
ESNext.Disposable
```

Explicit methods such as:

```txt
release()
dispose()
unsubscribe()
close()
```

remain available without relying on `await using` syntax.

Syntax-level explicit resource management support should be verified in the deployed Node.js version and toolchain.

---

# **39. Source-Valid Security Patterns**

## **39.1 Deny dangerous commands locally**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  profile: 'enterprise',
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.sendCommand([
    'FLUSHALL',
  ]);
} catch (error) {
  console.error({
    code: error.code,
    delivery: error.delivery,
    command: error.command,
  });
} finally {
  await redis.close({
    drain: false,
  });
}
```

### **Behavior**

* The command is rejected before encoding.
* No connection is required.
* `delivery` is `not_admitted`.
* No Redis command is sent.

### **Limitation**

The policy protects only its recognized dangerous set.

## **39.2 Require TLS for configured password authentication**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  host: 'redis.example.test',
  port: 6379,
  tls: true,
  username: 'service',
  password: 'application-supplied-secret',

  security: {
    requireTlsForPassword: true,
  },

  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

try {
  await redis.connectAsync({
    timeoutMs: 5_000,
  });
} finally {
  await redis.close({
    drain: true,
    timeoutMs: 5_000,
  });
}
```

### **Behavior**

* Node.js TLS transport is selected.
* Password bootstrap occurs only after the TLS connection event.
* The constructor would reject the same configured password over ordinary TCP under this security policy.

### **Limitation**

The setting does not inspect later raw AUTH commands.

## **39.3 Log normalized options through the safe helper**

```js
import {
  RawNodeRedis,
  safeRedisOptions,
} from 'rawnode-redis';

const redis = new RawNodeRedis({
  url: 'rediss://service:application-secret@redis.example.test:6380/0',
  autoConnect: false,
  lazyConnect: true,
});

console.log(
  safeRedisOptions(redis.options),
);

await redis.close({
  drain: false,
});
```

### **Behavior**

The safe copy replaces the raw URL and password.

### **Limitation**

Custom configuration extensions and bootstrap command arguments are not universally redacted.

## **39.4 Observe redacted command previews**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,

  observability: {
    redact: true,
  },
});

redis.on('error', console.error);

redis.on('command:start', ({ command, argsPreview }) => {
  console.log({
    command,
    argsPreview,
  });
});

try {
  await redis.connectAsync();

  await redis.set(
    'session:42',
    'sensitive-session-value',
  );
} finally {
  await redis.close({
    drain: true,
  });
}
```

The preview is shaped as:

```js
[
  'SET',
  'session:42',
  '[redacted]',
]
```

The key remains visible.

## **39.5 Isolate a connection-scoped command**

```js
import { RawNodeRedis } from 'rawnode-redis';

const redis = new RawNodeRedis({
  autoConnect: false,
  lazyConnect: true,
});

redis.on('error', console.error);

let lease;

try {
  await redis.connectAsync();

  lease = await redis.acquireRole(
    'maintenance',
    {
      timeoutMs: 5_000,
    },
  );

  await lease.client.sendCommand(
    ['SELECT', 1],
    {
      dedicated: false,
      role: 'maintenance',
    },
  );
} finally {
  // SELECT changes connection-local state. Do not return this resource
  // to ordinary pool reuse.
  await lease?.release({
    destroy: true,
  }).catch(() => {});

  await redis.close({
    drain: true,
  });
}
```

### **Behavior**

* The command runs on a pooled duplicate client.
* The lease is destroyed after the connection-local state change.
* The parent main connection remains on its configured database.

### **Limitation**

The pool’s ordinary validator checks readiness, not every possible connection-state mutation.

---

# **40. Security Non-Goals**

## **40.1 No local Redis ACL implementation**

The client can authenticate and Redis can enforce ACL permissions.

The client does not implement its own Redis ACL engine.

## **40.2 No command allowlist**

The current policy denies a fixed dangerous set. It does not provide a general command allowlist.

## **40.3 No key-level authorization**

Namespaces and routing keys do not prevent direct access to other keys through the underlying client.

## **40.4 No script or Function audit**

Lua and Function source is sent to Redis as supplied after local size/name validation where applicable.

## **40.5 No JSON schema validation**

JSON parsing and stringification do not validate application schemas.

## **40.6 No automatic HTML or log escaping**

Redis values are returned as data. Safe rendering and log handling remain application responsibilities.

## **40.7 No exactly-once guarantee**

Timeouts, disconnects, Stream redelivery, Pub/Sub delivery, idempotency helpers, and transactions do not establish exactly-once application effects.

## **40.8 No transaction rollback**

Redis transaction behavior remains external and does not provide SQL-style rollback.

## **40.9 No distributed-lock correctness guarantee**

Primitive lock helpers provide Redis-backed operations and fence values. External fence enforcement and deployment correctness remain application concerns.

## **40.10 No universal secret erasure**

Passwords and private key material remain in JavaScript objects and memory as required for connection and reconnect behavior.

The client does not overwrite those values in memory after use.

---

# **41. Confirmed Limitations and Security Boundaries**

## **41.1 Strict policy blocks only a fixed dangerous set**

Unknown and ordinary write commands remain allowed.

## **41.2 `security.redact` does not control current client redaction**

Use `observability.redact`.

## **41.3 Redaction is command-specific and incomplete**

It is not a universal data-loss-prevention system.

## **41.4 `SETEX` and `PSETEX` values are not correctly concealed**

The current helper replaces their expiration argument rather than their value.

## **41.5 `SCRIPT LOAD` source is visible in command previews**

No current redaction rule covers it.

## **41.6 Default `FUNCTION LOAD REPLACE` can expose source**

The helper replaces the `REPLACE` token position instead of the following library source.

## **41.7 Lua and Function arguments can remain visible**

`EVALSHA`, `FCALL`, and related argument values are not generally redacted.

## **41.8 Event Error objects are not universally redacted**

Selected flight records are sanitized; emitted and rejected errors can retain original information.

## **41.9 Command policy can be bypassed through lower-level paths**

Bootstrap, direct connection writes, dedicated publisher writes, and Pub/Sub connection writes do not enter the high-level policy function.

## **41.10 Generic binary command tokens are not classified consistently**

Use strings for command and subcommand names.

## **41.11 Caller-owned Buffers can change after policy inspection**

Treat all submitted binary arguments as immutable.

## **41.12 Transaction command policy is not preflighted as one unit**

A denial can occur after other transaction sends were initiated.

## **41.13 Configured passwords do not require TLS by default**

Enable the explicit password/TLS policy when that local configuration guard is required.

## **41.14 TLS configuration is delegated to Node.js**

The client does not implement separate certificate pinning or trust management.

## **41.15 ACL capability reporting is configuration-derived**

It does not prove successful authentication or authorization.

## **41.16 Optional bootstrap commands can ignore `NOPERM`**

This includes client tracking unless it is marked required.

## **41.17 Publisher reply suppression removes error evidence**

Fast publishing cannot expose Redis’s per-command result.

## **41.18 The committed pending queue is not hard-bounded**

Health thresholds do not prevent admission.

## **41.19 Cache and queue byte limits are estimates or partial limits**

They do not represent complete process heap usage.

## **41.20 Runtime is Node.js ESM only**

The package declares Node.js `>=20.0.0` and no CommonJS export condition.

---

# **42. Chapter Summary**

`RawNodeRedis` combines several distinct security mechanisms:

```txt
configuration normalization
        │
        ├─ URL and TLS handling
        ├─ prototype-key filtering
        └─ optional TLS requirement for passwords

command policy
        │
        ├─ static command metadata
        ├─ fixed dangerous-command set
        └─ pre-admission denial

observability redaction
        │
        ├─ selected command arguments
        ├─ selected diagnostic errors
        └─ command-specific, shallow rules

transport and protocol limits
        │
        ├─ encoder limits
        ├─ parser limits
        ├─ offline queue limits
        └─ tombstone safety budgets

delivery metadata
        │
        ├─ not_admitted
        ├─ queued_offline
        ├─ not_written
        ├─ possibly_written
        └─ reply_received
```

The central security rules are:

```txt
The enterprise profile denies the current fixed dangerous-command set.

Strict policy is not a general allowlist or Redis ACL implementation.

Pipeline commands are all policy-checked before admission.

Transaction commands are policy-checked individually during execution.

Bootstrap, Pub/Sub, and fast-publisher writes bypass the high-level policy.

Use strings—not generic binary views—for command and subcommand tokens.

Do not mutate Buffer arguments while operations can still be written.

Command redaction is selective and contains current command-shape gaps.

security.redact is not the current client preview setting.

Use observability.redact for client command previews.

Do not log client.options directly.

Use safeRedisOptions() as a selective configuration-redaction helper.

Password authentication does not imply encryption.

TLS must be explicitly configured or selected through rediss://.

requireTlsForPassword is disabled by default.

Redis ACL authorization and server feature support remain external behavior.

Timeouts and disconnects can leave writes ambiguous.

The package requires ESM on Node.js 20 or later.
```

Reply: “Begin Chapter 17” to continue.
