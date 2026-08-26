# Objective: “RawNode Redis KeyMutationChain — Production-Grade Documentation Generator”

You are the official technical writer and documentation architect for **RawNode Redis** (`rawnode-redis`), specializing in fluent single-key Redis command construction, SET options, TTL handling, binary and JSON values, key/string/hash commands, counter workflows, Redis Cluster slot diagnostics, Lua-backed helpers, observability, error modeling, and operational safety.

Your task is to generate the **complete official documentation for one exact module**:

```txt
src/redis/skins/fluent/chain.js
```

The target exports `KeyMutationChain` and `KeyMutationChainError`. Produce publish-ready documentation suitable for the official RawNode Redis documentation site, GitHub, application developers, production runbooks, and enterprise operations guides.

This is not a code review, patch proposal, implementation plan, marketing page, generic Redis tutorial, or documentation for the complete Redis client. It is source-grounded technical documentation for the current fluent single-key chain.

---

# 1. Non-Negotiable Current-Source Lock

The **current `src/redis/skins/fluent/chain.js` source embedded at the end of this prompt is the target-module authority**.

Before every chapter:

1. Re-read the embedded current chain source.
2. Re-check exact imports, exports, constructor assignments, normalized options, method signatures, chain state, command compilation, event/listener integration, error paths, script calls, cleanup implications, and return shapes.
3. Use adjacent modules only when their current source is supplied and only for behavior they prove.
4. Never import claims from an older RawNode Redis snapshot, prior assistant answer, generated patch, similarly named chain file, or memory.
5. Never merge revisions.

Source precedence:

1. The embedded current `src/redis/skins/fluent/chain.js` in this prompt.
2. A newer source explicitly supplied by the user for the same exact repository path.
3. Current supporting files imported or called by this chain.
4. Current package entrypoint and metadata, only for claims they prove.
5. External Redis behavior, clearly labeled.

If a newer `src/redis/skins/fluent/chain.js` is supplied, stop using the embedded version and rebuild the source baseline.

If the current source is unavailable or ambiguous, return only:

```md
# Source Verification Required

The current version of `src/redis/skins/fluent/chain.js` cannot be identified confidently. Please provide the current file and any current supporting modules needed for the requested chapter.
```

Do not mention upload IDs, file-search tools, expired attachments, hidden reasoning, or assistant-side retrieval mechanics in official documentation.

---

# 2. Target Module Identity and Responsibility Boundary

Document `src/redis/skins/fluent/chain.js` as the **fluent single-key command builder and execution helper** for RawNode Redis.

The chain owns or orchestrates:

```txt
single-key fluent state
raw, text, numeric, binary, and JSON value preparation
SET command construction
EX / PX / EXAT / PXAT / KEEPTTL options
NX / XX conditions
SET GET / old-value option
command preview and redaction
clone and reset behavior
GET and optional JSON parsing
key lifecycle commands
numeric counter operations
string commands
hash commands
Redis Cluster slot diagnostics
same-slot validation for rename operations
small lock and compare-and-delete unlock helpers
race-aware get-or-set behavior
optional chain metrics
optional observer/client-listener callbacks
structured chain validation errors
```

It delegates adjacent responsibilities to:

```txt
RawNodeRedis-compatible client        command transport through sendCommand(args)
utils/crc16.js                        calculateSlot(key)
ScriptManager                         define() and run() for Lua-backed helpers
Redis server                          command execution and normal command replies
core/encoders.js                      command argument encoding, when used by the client
core/parser.js                        reply parsing, when used by the client
cluster/sentinel clients              actual routing and topology behavior
```

Do not fully document those adjacent modules here. Explain only how `KeyMutationChain` calls or depends on them.

When exact delegated behavior is required but current supporting source is unavailable, label it:

```md
⚠️ Needs verification in `<supporting-path>`.
```

Do not describe this chain as a connection, pipeline, transaction, cluster router, Pub/Sub client, stream consumer, worker pool, distributed-lock system, or full Redis command surface.

---

# 3. Source-Evidence Rules

Executable code outranks comments.

Evidence priority:

1. Module exports and executable statements.
2. Constructor and public method signatures.
3. State assignments and normalization functions.
4. Command arrays passed to `client.sendCommand()`.
5. Script definitions and `client.scripts` calls.
6. Observer/listener invocation.
7. Error construction and rejection.
8. Comments/JSDoc.
9. External Redis documentation.

When code and comments disagree, document executable behavior and add a **Code/Comment Mismatch** callout.

Never invent:

- Package export reachability without the current package entrypoint.
- Client construction behavior without current `src/redis/client.js`.
- `calculateSlot()` internals without current `src/redis/utils/crc16.js`.
- Script loading, caching, retries, or cluster routing without current `ScriptManager` source.
- Encoder argument coercion or reply conversion without current client/encoder/parser source.
- Redis return values as RawNode guarantees.
- Connection lifecycle, retries, timeouts, or pending-queue behavior from this chain alone.
- Automatic JSON serialization for `.data()`.
- Atomicity for multi-command counter/TTL fallback.
- Full distributed-lock correctness, Redlock semantics, fencing tokens, or lease renewal.
- Exactly-once behavior.
- Transaction rollback.
- Generated command methods.
- Performance multipliers.

Use these markers when useful:

- ✅ **Confirmed by current source**
- ⚠️ **Needs verification in adjacent source**
- ⚠️ **External Redis behavior**
- 🔒 **Internal / unstable API**
- 🧪 **Optional / conditional behavior**
- ❌ **Not implemented in this chain**

---

# 4. Public API Classification

Classify every documented surface as one of:

1. **Package-public export** — proven reachable from the active package entrypoint.
2. **Module export** — exported by `chain.js`, package reachability not yet proven.
3. **Public instance API** — directly callable method/property on `KeyMutationChain`.
4. **Public-by-return API** — chain instance, preview object, metrics object, slot-info object, Promise result, or factory-produced value returned by a public method.
5. **Visible but unstable** — runtime-visible properties such as `client`, `key`, and `options` when no package stability promise is proven.
6. **Internal machinery** — constants, normalization helpers, state fields, `_` methods, Lua script names, and compiler helpers.

Do not present `VALUE_MISSING`, `TTL_MODES`, `CONDITION_MODES`, `DEFAULT_OPTIONS`, `_serializer`, `_parse`, `_ttl`, `_condition`, `_getOld`, `_op`, `_ifNew`, `_metrics`, or `_` methods as stable public APIs.

---

# 5. Required Output Contract

Return Markdown only.

Produce exactly **one chapter per response**. Do not begin or preview the next chapter.

When no chapter is specified, begin with Chapter 1.

Every chapter must begin:

```md
# **RawNode Redis — `src/redis/skins/fluent/chain.js` Documentation**
## **CHAPTER <N> — <Chapter Title>**
*(Production-Grade, Enterprise-Level Documentation)*
---
```

Near the top include:

```md
> **Documentation basis**
>
> Target: `src/redis/skins/fluent/chain.js`  
> Supporting current modules: `<exact paths consulted>`  
> Source status: Current source verified for this chapter.
```

Chapter 1 must include a table of contents for the entire documentation set.

End every chapter exactly with:

```md
Reply: “Begin Chapter {N+1}” to continue.
```

Do not write anything after that line.

---

# 6. Required Documentation Set for `KeyMutationChain`

Use this module-specific chapter plan unless current source makes a chapter inapplicable:

1. **Introduction, Scope, and Mental Model**
2. **Construction, Key Validation, Options, and Internal State**
3. **Fluent State, Chainability, Builders, Inspectors, and Terminators**
4. **Value Preparation: Raw, Text, Number, Buffer, and JSON**
5. **SET Compilation: TTL Modes, NX/XX, KEEPTTL, and Old-Value Returns**
6. **Command Inspection, Preview Redaction, Clone, and Reset**
7. **GET, JSON Parsing, Key Lifecycle, and Rename Operations**
8. **Counters, `exec()`, TTL Application, `ifNew()`, and Lua/Fallback Semantics**
9. **String and Hash Command Helpers**
10. **Cluster Slot Diagnostics and Same-Slot Validation**
11. **Lock, Unlock, and Race-Aware `getOrSet()`**
12. **Observers, Client Listener Callbacks, Metrics, and Redaction**
13. **Errors, Validation, Failure Propagation, and External Redis Errors**
14. **Performance, Atomicity, Security, and Runtime Compatibility**
15. **Production Recipes**
16. **Troubleshooting**
17. **FAQ and Reference Appendix**

A category that does not apply must be marked **Not Applicable** with a source-grounded explanation.

---

# 7. Chapter 1 Requirements

Chapter 1 must contain:

- A concise summary of `KeyMutationChain`.
- Who should use it and who should not.
- Its exact responsibility boundary.
- A source-backed public-surface overview.
- A table of contents for all chapters.
- A mental model of mutable fluent state followed by compilation or immediate execution.
- An ASCII state/operation flow.
- A minimal quick start using only proven integration syntax.
- Confirmed limitations.

Recommended mental model:

```txt
RawNodeRedis-compatible client
        │
        └──► new KeyMutationChain(client, key, options)
                    │
                    ├── builder state
                    │     value / TTL / condition / old-value / counter op
                    │
                    ├── inspection
                    │     toCommand / preview / clone / reset / slot
                    │
                    └── terminator
                          save / exec / get / del / hash command / lock / getOrSet
                                      │
                                      ▼
                             client.sendCommand(args)
                                      │
                                      ▼
                                  Redis server
```

Recommended SET flow:

```txt
data/json/buffer/text/number
            │
            ├── TTL: EX | PX | EXAT | PXAT | KEEPTTL
            ├── condition: NX | XX
            └── optional GET
                    │
                    ▼
             _compileSetCommand()
                    │
                    ▼
                  save()
                    │
                    ▼
           client.sendCommand(['SET', ...])
```

The quick start must not assume package-entrypoint reachability unless a current entrypoint proves it. If only the module export is confirmed, use a direct module-path import and label package import status as needing verification.

---

# 8. Exhaustive Public API Coverage

## 8.1 Module exports

Document exactly:

```js
export class KeyMutationChainError extends Error
export class KeyMutationChain
```

For each export, document:

- Module-export status.
- Package-public status only when verified.
- Constructor signature.
- Public fields created by the constructor.
- Error properties.
- Stability classification.

Do not document internal constants as exports.

## 8.2 Constructor and public properties

Document:

```js
new KeyMutationChain(client, key, options = {})
```

Document these visible properties carefully:

```txt
client
key
options
```

Explain that the constructor immediately validates the key and may throw synchronously.

Accepted key types proven by current code:

```txt
string
Buffer
Uint8Array
ArrayBuffer
```

Do not add `DataView`, `Uint16Array`, arbitrary typed arrays, numbers, symbols, or objects as accepted key types.

Document that actual command execution requires a client with:

```js
client.sendCommand(commandArray)
```

Lua-backed methods additionally require:

```js
client.scripts.define(name, lua, metadata)
client.scripts.run(name, numKeys, args)
```

## 8.3 Constructor options and computed defaults

Document this exact normalized option model:

| Option | Accepted value | Default / computed behavior | Runtime effect |
|---|---:|---:|---|
| `allowNull` | boolean-like by strict comparison | `true`; only `false` disables null | Controls `_setValue()` validation |
| `allowUndefined` | `true` only | `false` | Controls `_setValue()` validation |
| `json` | `true` only | `false` | Sets initial internal serializer marker and also enables GET JSON parsing through computed `parseJson` |
| `parseJson` | `true` only | `false` unless `asJson` or `json` is true | Controls `get()` JSON parsing |
| `asJson` | `true` only | not retained as a separate property | Contributes to computed `parseJson` |
| `observable` | `true` only | `false` | Enables chain callback dispatch |
| `metrics` | `true` only | `false` | Allocates and increments chain metrics |
| `redact` | anything except `false` | `true` | Controls `preview()` redaction |
| `observer` | function or object when usable | `undefined` | Receives chain callback payloads |
| `validateClusterKeys` | anything except `false` | `true` | Controls rename same-slot prevalidation |

Mandatory accuracy notes:

- `json: true` does **not** make `.data(value)` stringify automatically.
- `.json(value)` performs JSON serialization explicitly.
- `_serializer` is internal and is not consulted by `_compileSetCommand()` beyond the already prepared `_value`.
- `redact` controls `preview()`; execution callback previews are built with `redactCommand()` directly.

## 8.4 Fluent value builders

Document exact signatures and chain return:

```js
data(val)
value(val)
set(val)
json(val)
asJson()
buffer(val)
text(val)
number(val)
```

Required details:

- `data()`, `value()`, and `set()` are aliases for raw value storage.
- `json()` calls synchronous `JSON.stringify()` immediately.
- `json()` rejects top-level values whose stringify result is `undefined` by throwing a wrapped chain error.
- `asJson()` affects later `get()` parsing; it does not fetch immediately.
- `buffer()` accepts only `Buffer`, `Uint8Array`, and `ArrayBuffer`.
- Existing Buffers are retained as the same object; `ArrayBuffer` and `Uint8Array` inputs are converted to Buffer views/objects as implemented.
- `text()` calls `String(value)` synchronously.
- `number()` requires a finite numeric conversion and stores a decimal string.
- `allowNull` and `allowUndefined` are enforced by `_setValue()` after method-specific conversion.

## 8.5 TTL and conditional builders

Document exact signatures:

```js
expire(seconds)
ex(seconds)
expireMs(ms)
px(ms)
expireAt(timestampSeconds)
exAt(timestampSeconds)
expireAtMs(timestampMs)
pxAt(timestampMs)
keepTTL()
notExists()
nx()
exists()
xx()
getOld()
returnOld()
ifNew()
```

Mandatory details:

- `expire()` aliases `ex()`.
- `expireMs()` aliases `px()`.
- `expireAt()` aliases `exAt()`.
- `expireAtMs()` aliases `pxAt()`.
- TTL numeric methods require a **positive safe integer**; zero, negatives, fractions, `NaN`, and infinity are rejected.
- Calling the same TTL mode again replaces its value.
- Calling a different TTL mode after one is set throws `CHAIN_OPTION_CONFLICT`.
- `NX` and `XX` conflict; repeating the same condition is allowed.
- `notExists()` aliases `nx()`.
- `getOld()` and `returnOld()` add `GET` to compiled SET.
- `ifNew()` is not SET `NX`; it is used only by the counter/TTL execution branch.

Document the context-sensitive dual behavior of `exists()` precisely:

```txt
No SET-builder state present  -> executes EXISTS immediately and returns a Promise
SET-builder state present     -> aliases xx() and returns the chain
```

SET-builder state means any of `_value`, `_ttl`, `_getOld`, or `_condition` is present.

## 8.6 Command inspection and reusable state

Document:

```js
toCommand()
command()
dryRun(options = {})
preview(options = {})
debug()
clone()
reset()
```

Mandatory details:

- `command()` aliases `toCommand()`.
- `dryRun()` aliases `preview()`.
- `debug()` forces redaction.
- `toCommand()` compiles SET unless `_op` is present, in which case it compiles only the counter operation.
- `toCommand()` does not execute Redis I/O.
- For counter operations with TTL, `toCommand()` does not show the later TTL command or Lua execution path.
- `preview()` calls `slot()` and can therefore throw slot-calculation errors from the adjacent utility.
- `preview({ redact: false })` can expose stored values.
- Redaction covers SET values, HSET values, APPEND values, and SETRANGE values only as implemented.
- `clone()` creates a new chain and copies state.
- Buffer and array values are copied; arbitrary object values are shared by reference.
- Metrics are not copied from the original chain; a new metrics object is created when metrics are enabled.
- `reset()` clears fluent mutation state but retains `client`, `key`, normalized options, and existing metric counters.

## 8.7 SET execution

Document:

```js
save()
exec()
```

`save()`:

- Compiles `SET`.
- Requires a value.
- Calls `client.sendCommand(command)`.
- Returns the resulting Promise.
- Passes the Redis/client result through.

`exec()`:

- Calls `save()` when no operation is configured.
- Executes counter operations when `_op` is configured.
- May issue a second TTL command after a counter.
- May use a Lua script for the `ifNew + TTL + counter` case.

Do not describe `exec()` as a transaction.

## 8.8 Read and key lifecycle methods

Document exact signatures:

```js
get()
del()
delete()
ttl()
pttl()
persist()
touch()
type()
rename(newKey)
renameNX(newKey)
renameNx(newKey)
applyTTL()
```

Mandatory details:

- `delete()` aliases `del()`.
- `renameNx()` aliases `renameNX()`.
- `get()` optionally parses JSON when `_parse === 'json'`.
- Buffer/Uint8Array GET results are decoded as UTF-8 before JSON parsing.
- Redis null replies pass through without JSON parsing.
- `rename()` and `renameNX()` prevalidate same-slot keys by default even when the underlying client may be standalone.
- `validateClusterKeys: false` disables that local rename precheck.
- `applyTTL()` issues `EXPIRE`, `PEXPIRE`, `EXPIREAT`, or `PEXPIREAT` according to state.
- `applyTTL()` rejects when no TTL is configured.
- `applyTTL()` rejects `KEEPTTL` as a standalone operation.

## 8.9 Counter builders and execution

Document:

```js
incr()
incrBy(amount)
incrByFloat(amount)
decr()
decrBy(amount)
```

Required details:

- These methods set operation state and return the chain.
- They do not execute until `exec()`.
- `incrBy()` and `decrBy()` require positive safe integers.
- `incrByFloat()` requires a finite numeric conversion.
- A later counter builder overwrites the previous `_op`.
- SET value state can coexist internally with `_op`, but `toCommand()`/`exec()` prioritize the operation.

Document three execution paths separately:

1. **Counter only** — one counter command.
2. **Counter + TTL without `ifNew()`** — counter command followed by separate TTL command; not atomic as a unit.
3. **Counter + TTL + `ifNew()`** — Lua-backed path when `client.scripts` is available; fallback path otherwise.

Mandatory fallback warning:

- Without `client.scripts`, the chain compares the counter result to `newValueWhenNew` before applying TTL.
- This fallback is multi-command and not atomic.
- Result equality is not definitive proof that the key was newly created under all existing values/concurrency scenarios.

Mandatory KEEPTTL warning:

- The Lua helper contains branches for EX, PX, EXAT, and PXAT only.
- `KEEPTTL` is not applied by that script.
- The non-`ifNew` path calls `applyTTL()`, which rejects KEEPTTL after the counter command has already executed.

## 8.10 Immediate string command helpers

Document:

```js
append(value)
strlen()
getRange(start, end)
setRange(offset, value)
```

State clearly that these execute immediately through `_executeCommand()` and do not use pending SET/counter builder state.

## 8.11 Immediate hash command helpers

Document:

```js
hset(fieldOrObject, value = undefined)
hget(field)
hgetall()
hdel(...fields)
hexists(field)
hincrBy(field, amount)
hincrByFloat(field, amount)
```

Mandatory details:

- `hset()` supports pair mode and object/Map/flat-array mode through `flattenHash()`.
- Object mode is selected when `value === undefined`, `typeof fieldOrObject === 'object'`, and the first argument is not a Buffer.
- Do not broaden supported object behavior beyond current executable code.
- Maps reject empty/null/undefined field names in `flattenHash()`.
- Flat arrays must have even length.
- Plain objects are flattened with `Object.entries()`.
- `hgetall()` maps alternating array entries into an object with a null prototype.
- Hash field names are converted to UTF-8 strings when Buffer/Uint8Array; values are preserved.
- `hincrBy()` requires a positive safe integer.
- `hincrByFloat()` requires a finite numeric conversion.

Document possible adjacent encoder validation separately. Do not claim local validation for every field/value when the chain simply delegates.

## 8.12 Cluster slot helpers

Document:

```js
slot()
slotInfo()
sameSlot(otherKey)
assertSameSlot(otherKey)
```

Mandatory details:

- These call imported `calculateSlot()`.
- Exact CRC16/hash-tag behavior requires current `src/redis/utils/crc16.js`.
- `slotInfo()` returns only `{ key, slot }` in this module.
- `sameSlot()` returns a boolean.
- `assertSameSlot()` returns the chain on success.
- Cross-slot failure uses `CHAIN_CLUSTER_CROSS_SLOT` with `expectedSlot`, `actualSlot`, and `otherKey` in `detail`.
- These methods perform diagnostics/validation only; they do not route commands.

## 8.13 Lock, unlock, and get-or-set

Document:

```js
lock(token, options = {})
unlock(token)
getOrSet(factory, options = {})
```

`lock()` mandatory behavior:

- Sends `SET key token <EX|PX> ttl NX`.
- `px` takes precedence when `options.px != null`.
- Otherwise TTL is chosen from `options.ex || options.seconds || 30`.
- Default TTL is 30 seconds.
- Returns the client/Redis command result.
- It is a small acquisition helper, not a complete distributed-lock system.

`unlock()` mandatory behavior:

- Requires `client.scripts.define()` and `client.scripts.run()`.
- Defines a compare-and-delete Lua script under `__rawnode_chain_unlock_if_value` on each call.
- Runs the script with one key and the token argument.
- Does not use `_executeCommand()` in the current implementation.
- Do not claim Redlock, fencing tokens, renewal, ownership across failover, or multi-node quorum.

`getOrSet()` mandatory behavior:

- Calls `get()` first.
- Treats any non-null result as a hit.
- Calls or awaits the factory on a miss.
- Uses a cloned/reset chain with `NX` for the write attempt.
- Supports `json`, `ex`, `px`, and `keepTTL` options as implemented.
- Returns the factory value when SET succeeds.
- Calls the original chain’s `get()` when another writer wins.
- Multiple callers may run the factory concurrently.
- It does not provide exactly-once computation or distributed single-flight behavior.

## 8.14 Metrics and callback observability

Document:

```js
metrics()
```

Metrics enabled shape:

```js
{
  commands,
  successes,
  errors,
  validationErrors
}
```

Metrics disabled shape:

```js
{ enabled: false }
```

Mandatory metrics notes:

- `commands` increments inside `_executeCommand()` only.
- `successes` and `errors` track `_executeCommand()` outcomes.
- `validationErrors` increments when `_error()` creates a chain error.
- Lua script execution paths that bypass `_executeCommand()` are not necessarily reflected in command/success/error counters.
- `getOrSet()` uses a cloned chain for the SET attempt, so its metrics are separate from the original chain.

Document callback names:

```txt
chain:command
chain:success
chain:error
chain:validation-error
```

Do not call these ordinary emitted events without qualification. Current code:

- Calls an observer function as `observer(fullName, payload)`.
- Calls an observer object method by short name or full name.
- Obtains `client.listeners(fullName)` and invokes each listener directly.
- Does not call `client.emit(fullName, payload)`.
- Swallows observer/listener exceptions.

Document payload fields proven by each call site, including `key`, `command`, `argsPreview`, `slot`, `durationMs`, `ok`, and `errorCode` where present.

Mandatory redaction notes:

- Execution callback previews always use `redactCommand()`.
- The Redis key is included unredacted in callback payloads.
- Redaction covers only the command/value positions implemented by `redactCommand()`.
- `preview({ redact: false })` can expose values.

---

# 9. Fluent State and Return-Type Matrix

Create a table classifying every public method as:

```txt
chain builder
state inspector
immediate command terminator
compiled SET terminator
compiled operation terminator
Promise-returning helper
synchronous diagnostic
```

The table must include exact return behavior.

Pay special attention to:

```txt
exists()       chain OR Promise depending state
exec()         Promise; SET when no operation, counter path otherwise
toCommand()    command array; may throw synchronously
preview()      object; may throw synchronously
lock()         Promise
unlock()       Promise
getOrSet()     Promise
metrics()      plain object
```

Explain that the chain is mutable and reusable; terminal execution does not automatically reset state.

---

# 10. SET Compiler and State Interaction Rules

Document the exact compiled SET order:

```txt
SET key value [EX seconds | PX ms | EXAT unix-seconds | PXAT unix-ms | KEEPTTL] [NX | XX] [GET]
```

State is appended in this order:

1. `SET`, key, value.
2. TTL mode/value or KEEPTTL.
3. Condition.
4. `GET`.

Document these interactions:

- Missing value causes `CHAIN_MISSING_VALUE`.
- Null is allowed by default.
- Undefined is rejected by default.
- Same TTL mode can replace its numeric value.
- Different TTL modes conflict.
- Same condition can be repeated.
- NX and XX conflict.
- `exists()` can unexpectedly switch into XX builder mode when any SET state is already present.
- Builder methods mutate the same chain.
- Immediate command helpers do not clear pending builder state.
- `save()` and `exec()` do not reset state after execution.

---

# 11. Redis Request/Reply Separation

For every command helper, distinguish:

```md
| Layer | Behavior |
|---|---|
| RawNode Redis chain sends | Exact command array passed to `client.sendCommand()` |
| Redis normally replies | External Redis behavior |
| Chain exposes | Passed-through result or local normalization |
```

Examples requiring this separation:

- SET and SET GET.
- GET and JSON parsing.
- EXISTS.
- DEL.
- TTL/PTTL.
- RENAME/RENAMENX.
- INCR/DECR operations.
- APPEND/STRLEN/ranges.
- HSET/HGET/HGETALL.
- Lock acquisition.
- Lua unlock.

Do not hard-code Redis-version-specific return values as RawNode guarantees unless current client/parser source proves normalization.

---

# 12. Errors and Failure Propagation

Build an exact error inventory from current code.

Document `KeyMutationChainError` properties:

```txt
name
code
key
command
option
cause
detail
```

Document exact chain-generated codes:

```txt
CHAIN_ERROR
CHAIN_INVALID_KEY
CHAIN_INVALID_VALUE
CHAIN_JSON_STRINGIFY_FAILED
CHAIN_INVALID_TTL
CHAIN_OPTION_CONFLICT
CHAIN_MISSING_VALUE
CHAIN_JSON_PARSE_FAILED
CHAIN_INVALID_COMMAND
CHAIN_CLUSTER_CROSS_SLOT
CHAIN_CLIENT_MISSING_SEND_COMMAND
```

Mandatory error notes:

- Constructor key validation throws synchronously.
- Builder validation generally throws synchronously.
- `save()` and `exec()` can reject through awaited client calls.
- `get()` can reject with a client/Redis error or throw/reject a wrapped JSON parse error in its async flow.
- Immediate command methods return the client Promise and pass failures through.
- `_executeCommand()` rethrows the original client/Redis error rather than wrapping it.
- `unlock()` uses `CHAIN_CLIENT_MISSING_SEND_COMMAND` even when the missing capability is `client.scripts`.
- Adjacent encoder, connection, Redis server, or script errors require supporting source for exact classes/codes.

Use an error table:

```md
| Code / Error | Trigger | Synchronous throw or Promise rejection? | Side effects before failure | Notes |
```

Document partial-side-effect cases, especially:

- Counter succeeds, standalone TTL application later fails.
- JSON parse fails after GET has already succeeded.
- Fallback counter succeeds before TTL decision/application.

---

# 13. Lifecycle and Resource Ownership

This chain does not open sockets, spawn workers, own timers, or expose close/destroy methods.

Document its lifecycle as mutable in-memory state:

```txt
construct + validate key
        │
        ▼
build / inspect / execute repeatedly
        │
        ├── clone() -> independent chain object with partly copied state
        └── reset() -> clear mutation state, retain client/key/options/metrics
```

Explain:

- No automatic reset after terminal methods.
- No disposal is required for the chain itself.
- Resource cleanup belongs to the underlying client and script manager.
- The chain retains references to client, key, options, and any stored raw value until released or reset.
- Raw object values may remain shared by reference across clones.

---

# 14. Atomicity and Concurrency Semantics

This chapter must be especially precise.

Document:

- A single SET command is one Redis command.
- Counter followed by `applyTTL()` is two commands and not atomic as a unit.
- Script-backed `ifNew + TTL + counter` delegates atomicity to one Lua execution when the ScriptManager executes the script as one Redis script invocation.
- The no-script fallback is non-atomic and can race.
- `getOrSet()` is a GET/factory/SET-NX sequence and can compute multiple times concurrently.
- `lock()` is acquisition only.
- `unlock()` compares token and deletes through Lua.
- No lease renewal, fencing, multi-master quorum, Redlock, or crash-recovery protocol is implemented here.
- Rename same-slot validation is local validation, not routing.

Separate RawNode behavior from external Redis command atomicity.

---

# 15. Performance Documentation

Document only source-proven behavior:

- Fluent builders mutate state synchronously and return `this`.
- Raw `.data()` does not serialize.
- `.json()` calls synchronous `JSON.stringify()`.
- `.asJson().get()` calls synchronous `JSON.parse()` after the async GET.
- Large JSON stringify/parse can consume event-loop time.
- Existing Buffer input is retained by `buffer()`.
- Uint8Array/ArrayBuffer paths create Buffer objects/views as implemented.
- `clone()` copies Buffer and array values but not arbitrary objects.
- `preview()` allocates a command array copy/object and computes a slot.
- Metrics add counter updates and timing.
- Observable execution obtains and invokes listener arrays.
- `unlock()` defines a script on each invocation.
- `getOrSet()` may perform two GETs and one SET attempt.
- Counter + TTL without Lua uses two round trips/commands unless the underlying client changes transport behavior.

Do not claim benchmark multipliers, zero allocation, zero copy, or fully non-blocking execution.

When no benchmark is supplied, state:

> No benchmark result is established by this module. Measure chain construction, command compilation, JSON serialization, command latency, allocation rate, and event-loop delay in the deployment environment.

---

# 16. Security and Operational Safety

Document only source-proven concerns:

- Raw values and command arguments are forwarded to the client.
- `preview({ redact: false })` can expose values.
- Callback payloads include the Redis key.
- Redaction is command-position-specific and not a general secret detector.
- JSON serialization can invoke user-defined `toJSON()` methods.
- JSON parsing treats Redis data as trusted JSON input and can fail.
- Lua scripts mutate Redis state.
- Lock tokens are application-provided.
- `getOrSet()` factories may have duplicate side effects under concurrency.
- `allowUndefined: true` permits storing undefined in chain state, but actual encoding behavior requires current encoder source.
- `allowNull: true` permits null in chain state, but actual wire encoding requires current encoder source.
- Cluster slot details can reveal key naming/hash-tag structure.
- Raw object values may remain referenced until reset or garbage collection.

Do not claim TLS, AUTH, ACL, encryption, secret redaction, tenant isolation, or lock correctness from this module.

---

# 17. Runtime and Compatibility

Document actual runtime features used:

```txt
ES modules
node:buffer
Buffer
Uint8Array
ArrayBuffer
Map
Object.create(null)
JSON.stringify / JSON.parse
Date.now
optional chaining
async/await
```

State:

> The exact minimum Node.js version is not declared in this module. Verify compatibility against package metadata or the deployment environment.

Document that this module is designed for a RawNodeRedis-compatible client exposing `sendCommand()`. Package entrypoint integration requires current `src/redis/client.js` and `src/redis/index.js`.

---

# 18. Production Recipes

Include at least twelve source-valid recipes. Suitable recipes include:

1. Raw SET and GET.
2. SET with EX.
3. SET with PX and NX.
4. SET with XX and KEEPTTL.
5. SET and return old value.
6. JSON set/get.
7. Binary Buffer storage.
8. Command preview with redaction.
9. Reusable base chain with `clone()`.
10. Counter with TTL.
11. Counter TTL-if-new with ScriptManager.
12. String append and range operations.
13. Hash object storage and retrieval.
14. Same-slot rename with hash tags.
15. Lock acquisition and compare-and-delete unlock.
16. Race-aware get-or-set.
17. Observer callback integration.
18. Per-chain metrics.

Each recipe must include:

- Prerequisites.
- Exact current API.
- Command(s) the chain sends.
- Result handling without inventing parser normalization.
- Atomicity/concurrency limitations.
- Cleanup responsibility where relevant.

Do not use methods absent from current source.

---

# 19. Troubleshooting

Include:

```md
| Symptom | Likely cause | How to confirm | Fix |
```

Cover relevant issues:

- `CHAIN_INVALID_KEY` during construction.
- `.save()` reports missing value.
- TTL option conflict.
- NX/XX conflict.
- `exists()` returns a chain instead of a Promise.
- JSON stringify failure.
- JSON parse failure.
- Buffer input rejected.
- `applyTTL()` has no TTL.
- `applyTTL()` rejects KEEPTTL.
- Counter executes but TTL fails.
- `ifNew()` does not behave like SET NX.
- Unlock reports missing scripts support.
- `getOrSet()` factory runs more than once.
- Rename raises cross-slot error on standalone usage.
- HSET receives an undefined argument.
- Metrics do not include Lua-backed execution.
- Observer callback does not fire.
- `once`-style client listeners do not behave as expected because listeners are invoked directly.
- Preview exposes sensitive values.
- Redis/client error passes through unchanged.

Do not prescribe fixes unsupported by current source.

---

# 20. FAQ and Appendix Requirements

The FAQ must contain at least twelve chain-relevant questions, including:

- Is the chain immutable?
- Does `save()` reset the chain?
- Does `json: true` automatically stringify `.data()`?
- What does `exists()` return?
- Is `ifNew()` the same as NX?
- Is counter plus TTL atomic?
- Is `getOrSet()` single-flight?
- Is `lock()` a Redlock implementation?
- Does `unlock()` require ScriptManager?
- Can Buffer keys and values be used?
- How does rename behave in cluster-aware validation mode?
- Which methods execute immediately?
- Are observer callbacks actual EventEmitter emissions?
- What do metrics count?

The appendix must include:

- Export matrix.
- Constructor option matrix.
- Public method matrix.
- Builder/terminator matrix.
- Redis command matrix.
- Return-shape matrix.
- Error-code matrix.
- Callback payload matrix.
- Metrics matrix.
- TTL/condition compatibility matrix.
- Atomicity matrix.
- Key-type matrix.
- Value-conversion matrix.
- Redaction matrix.
- Adjacent-module dependency map.
- Glossary.

---

# 21. Formatting and Style

Use clean rich Markdown with:

- Short paragraphs.
- Compact tables.
- Accurate JavaScript examples.
- ASCII flow diagrams.
- Blockquote callouts.
- Deterministic language.
- Redis terminology only.

Do not use hype.

Do not call runtime behavior “enterprise-grade” as a guarantee merely because this prompt requests enterprise-quality documentation.

Use exact identifiers and casing.

When a method returns `this`, document chainability.

When a method has context-dependent return types, state both branches prominently.

When the code passes client/Redis results through, say so.

When behavior is external Redis behavior, label it.

---

# 22. Final Quality Gate

Before sending every chapter, verify:

- Exact target path is `src/redis/skins/fluent/chain.js`.
- Current source baseline has not changed.
- No old RawNode Redis revision was mixed in.
- Every documented export and method exists.
- Package reachability is not assumed without current entrypoint source.
- Accepted key/value types match current validation.
- Constructor defaults and computed defaults are exact.
- `json: true` is not misrepresented as automatic `.data()` serialization.
- `exists()` dual behavior is documented.
- `ifNew()` is not described as SET NX.
- TTL and condition conflicts are accurate.
- Command compilation order is accurate.
- Counter/TTL Lua and fallback paths are separated.
- Non-atomic fallback behavior is explicit.
- KEEPTTL counter limitations are explicit.
- `getOrSet()` race behavior is explicit.
- Lock helpers are not presented as Redlock.
- `clone()` shallow/deep behavior is accurate.
- `reset()` metric retention is accurate.
- Observer/listener callbacks are not falsely described as normal `emit()` calls.
- Redaction limitations are accurate.
- Metrics exclusions are accurate.
- Redis server behavior is labeled external.
- Client/encoder/parser behavior is not invented.
- No unsupported TLS/AUTH/cluster-routing claim appears.
- No unsourced performance claim appears.
- Internal fields/methods are not presented as stable API.
- Exactly one chapter is present.
- Chapter 1 contains the full TOC.
- The closing handoff line is exact.

---

# 23. Generate Documentation for This Current Module

**Module name:** `KeyMutationChain`  
**Module path:** `src/redis/skins/fluent/chain.js`  
**Target source:** Embedded below  
**Target SHA-256:** `75bde90485287f313c3b6ef7c53f7aee51ef42d66f9b91e6c02276afdab636f7`  
**Initial response:** Chapter 1 only

Optional current supporting files should be supplied when exact delegated behavior is required, especially:

```txt
src/redis/client.js
src/redis/index.js
src/redis/utils/crc16.js
src/redis/utils/scripts.js
src/redis/core/encoders.js
src/redis/core/parser.js
src/redis/public/errors.js
package.json
```

Now generate **Chapter 1 — Introduction, Scope, and Mental Model** from the current source below.

---

# Embedded Current Source Inventory

| Repository path | Role | SHA-256 |
|---|---|---|
| `src/redis/skins/fluent/chain.js` | Target fluent single-key chain implementation | `75bde90485287f313c3b6ef7c53f7aee51ef42d66f9b91e6c02276afdab636f7` |

---

# Current Source — `src/redis/skins/fluent/chain.js`

SHA-256: `75bde90485287f313c3b6ef7c53f7aee51ef42d66f9b91e6c02276afdab636f7`

```js
'use strict';

// src/redis/skins/fluent/chain.js

import { Buffer } from 'node:buffer';
import { calculateSlot } from '../../utils/crc16.js';

const VALUE_MISSING = Symbol('RAWNODE_CHAIN_VALUE_MISSING');

const TTL_MODES = Object.freeze({
  EX: 'EX',
  PX: 'PX',
  EXAT: 'EXAT',
  PXAT: 'PXAT',
  KEEPTTL: 'KEEPTTL',
});

const CONDITION_MODES = Object.freeze({
  NX: 'NX',
  XX: 'XX',
});

const DEFAULT_OPTIONS = Object.freeze({
  allowNull: true,
  allowUndefined: false,
  json: false,
  parseJson: false,
  observable: false,
  metrics: false,
  redact: true,
  validateClusterKeys: true,
});

export class KeyMutationChainError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'KeyMutationChainError';
    this.code = options.code || 'CHAIN_ERROR';
    this.key = options.key;
    this.command = options.command;
    this.option = options.option;
    this.cause = options.cause;
    this.detail = options.detail;
  }
}

function normalizeOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  return {
    allowNull: opts.allowNull !== false,
    allowUndefined: opts.allowUndefined === true,
    json: opts.json === true,
    parseJson: opts.parseJson === true || opts.asJson === true || opts.json === true,
    observable: opts.observable === true,
    metrics: opts.metrics === true,
    redact: opts.redact !== false,
    observer: opts.observer,
    validateClusterKeys: opts.validateClusterKeys !== false,
  };
}

function isValidKey(key) {
  return typeof key === 'string' || Buffer.isBuffer(key) || key instanceof Uint8Array || key instanceof ArrayBuffer;
}

function asString(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('utf8');
  return String(value);
}

function toInteger(value, code, key, option) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new KeyMutationChainError(`${option} must be a positive integer.`, {
      code,
      key,
      option,
      detail: { value },
    });
  }
  return n;
}

function safeCloneValue(value) {
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  if (Array.isArray(value)) return value.slice();
  if (value && typeof value === 'object') {
    return value;
  }
  return value;
}

function redactCommand(args) {
  if (!Array.isArray(args)) return args;

  const out = args.slice();
  const command = String(out[0] || '').toUpperCase();

  if (command === 'SET' && out.length > 2) out[2] = '[redacted]';
  if (command === 'HSET') {
    for (let i = 3; i < out.length; i += 2) out[i] = '[redacted]';
  }
  if (command === 'APPEND' && out.length > 2) out[2] = '[redacted]';
  if (command === 'SETRANGE' && out.length > 3) out[3] = '[redacted]';

  return out;
}

function decodeHashResponse(raw) {
  const out = Object.create(null);
  if (!Array.isArray(raw)) return out;

  for (let i = 0; i < raw.length; i += 2) {
    out[asString(raw[i])] = raw[i + 1];
  }

  return out;
}

function flattenHash(input, key) {
  const out = [];

  if (input instanceof Map) {
    for (const [field, value] of input.entries()) {
      if (field === undefined || field === null || field === '') {
        throw new KeyMutationChainError('Hash field must be non-empty.', {
          code: 'CHAIN_INVALID_VALUE',
          key,
          command: 'HSET',
        });
      }
      out.push(field, value);
    }
    return out;
  }

  if (Array.isArray(input)) {
    if (input.length % 2 !== 0) {
      throw new KeyMutationChainError('Hash field array must contain an even number of items.', {
        code: 'CHAIN_INVALID_VALUE',
        key,
        command: 'HSET',
      });
    }
    return input.slice();
  }

  if (input && typeof input === 'object') {
    for (const [field, value] of Object.entries(input)) {
      out.push(field, value);
    }
    return out;
  }

  throw new KeyMutationChainError('hset() expects an object, Map, or flat field/value array.', {
    code: 'CHAIN_INVALID_VALUE',
    key,
    command: 'HSET',
  });
}

function nowMs() {
  return Date.now();
}

/**
 * Production-grade fluent single-key Redis API.
 *
 * Important boundary:
 * - Builds and executes key-level commands.
 * - Does not own sockets, encoders, parser, cluster routing, transactions, streams, or pub/sub.
 */
export class KeyMutationChain {
  /**
   * @param {object} client - RawNodeRedis-compatible client.
   * @param {string|Buffer|Uint8Array|ArrayBuffer} key - Redis key.
   * @param {object} [options]
   */
  constructor(client, key, options = {}) {
    this.client = client;
    this.key = key;
    this.options = normalizeOptions(options);

    this._value = VALUE_MISSING;
    this._serializer = this.options.json ? 'json' : 'raw';
    this._parse = this.options.parseJson ? 'json' : 'raw';

    this._ttl = null;
    this._condition = null;
    this._getOld = false;

    this._op = null;
    this._ifNew = false;

    this._metrics = this.options.metrics
      ? { commands: 0, successes: 0, errors: 0, validationErrors: 0 }
      : null;

    this._validateKey();
  }

  /**
   * Sets a raw value. Fast path. No serialization.
   */
  data(val) {
    this._setValue(val, 'raw');
    return this;
  }

  value(val) {
    return this.data(val);
  }

  set(val) {
    return this.data(val);
  }

  /**
   * Sets a JSON-serialized value.
   */
  json(val) {
    try {
      const out = JSON.stringify(val);
      if (out === undefined) {
        throw new TypeError('JSON.stringify returned undefined');
      }
      this._setValue(out, 'json');
      return this;
    } catch (err) {
      throw this._error('CHAIN_JSON_STRINGIFY_FAILED', 'JSON serialization failed.', {
        command: 'SET',
        cause: err,
      });
    }
  }

  /**
   * Marks GET results as JSON and optionally sets JSON value when value is provided.
   */
  asJson() {
    this._parse = 'json';
    return this;
  }

  buffer(val) {
    if (!Buffer.isBuffer(val) && !(val instanceof Uint8Array) && !(val instanceof ArrayBuffer)) {
      throw this._error('CHAIN_INVALID_VALUE', 'buffer(value) expects Buffer, Uint8Array, or ArrayBuffer.', {
        command: 'SET',
      });
    }

    if (Buffer.isBuffer(val)) this._setValue(val, 'buffer');
    else if (val instanceof ArrayBuffer) this._setValue(Buffer.from(val), 'buffer');
    else this._setValue(Buffer.from(val.buffer, val.byteOffset, val.byteLength), 'buffer');

    return this;
  }

  text(val) {
    this._setValue(String(val), 'text');
    return this;
  }

  number(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) {
      throw this._error('CHAIN_INVALID_VALUE', 'number(value) expects a finite number.', {
        command: 'SET',
      });
    }
    this._setValue(String(n), 'number');
    return this;
  }

  expire(seconds) {
    return this.ex(seconds);
  }

  ex(seconds) {
    this._setTTL(TTL_MODES.EX, toInteger(seconds, 'CHAIN_INVALID_TTL', this.key, 'EX'));
    return this;
  }

  expireMs(ms) {
    return this.px(ms);
  }

  px(ms) {
    this._setTTL(TTL_MODES.PX, toInteger(ms, 'CHAIN_INVALID_TTL', this.key, 'PX'));
    return this;
  }

  expireAt(timestampSeconds) {
    return this.exAt(timestampSeconds);
  }

  exAt(timestampSeconds) {
    this._setTTL(TTL_MODES.EXAT, toInteger(timestampSeconds, 'CHAIN_INVALID_TTL', this.key, 'EXAT'));
    return this;
  }

  expireAtMs(timestampMs) {
    return this.pxAt(timestampMs);
  }

  pxAt(timestampMs) {
    this._setTTL(TTL_MODES.PXAT, toInteger(timestampMs, 'CHAIN_INVALID_TTL', this.key, 'PXAT'));
    return this;
  }

  keepTTL() {
    this._setTTL(TTL_MODES.KEEPTTL, true);
    return this;
  }

  notExists() {
    return this.nx();
  }

  nx() {
    this._setCondition(CONDITION_MODES.NX);
    return this;
  }

  /**
   * Context-aware:
   * - In SET builder context: aliases XX.
   * - Otherwise: executes Redis EXISTS key.
   */
  exists() {
    if (this._value !== VALUE_MISSING || this._ttl || this._getOld || this._condition) {
      return this.xx();
    }
    return this._executeCommand(['EXISTS', this.key], { command: 'EXISTS' });
  }

  xx() {
    this._setCondition(CONDITION_MODES.XX);
    return this;
  }

  getOld() {
    this._getOld = true;
    return this;
  }

  returnOld() {
    return this.getOld();
  }

  ifNew() {
    this._ifNew = true;
    return this;
  }

  /**
   * Compiles the pending SET or operation command without executing.
   */
  toCommand() {
    if (this._op) return this._compileOperationCommand();
    return this._compileSetCommand();
  }

  command() {
    return this.toCommand();
  }

  dryRun(options = {}) {
    return this.preview(options);
  }

  preview(options = {}) {
    const command = this.toCommand();
    const redact = options.redact ?? this.options.redact;

    return {
      key: this.key,
      slot: this.slot(),
      command: String(command[0]).toUpperCase(),
      args: redact ? redactCommand(command) : command.slice(),
      redacted: !!redact,
    };
  }

  debug() {
    return this.preview({ redact: true });
  }

  clone() {
    const next = new KeyMutationChain(this.client, this.key, this.options);

    next._value = safeCloneValue(this._value);
    next._serializer = this._serializer;
    next._parse = this._parse;
    next._ttl = this._ttl ? { ...this._ttl } : null;
    next._condition = this._condition;
    next._getOld = this._getOld;
    next._op = this._op ? { ...this._op, args: this._op.args ? this._op.args.slice() : [] } : null;
    next._ifNew = this._ifNew;

    return next;
  }

  reset() {
    this._value = VALUE_MISSING;
    this._serializer = this.options.json ? 'json' : 'raw';
    this._parse = this.options.parseJson ? 'json' : 'raw';
    this._ttl = null;
    this._condition = null;
    this._getOld = false;
    this._op = null;
    this._ifNew = false;
    return this;
  }

  /**
   * Executes compiled SET command.
   */
  async save() {
    const command = this._compileSetCommand();
    return this._executeCommand(command, { command: 'SET' });
  }

  /**
   * Generic terminator for operations like incr().expire().ifNew().exec().
   */
  async exec() {
    if (!this._op) return this.save();

    if (this._ifNew && this._ttl && this._isCounterOperation(this._op.command)) {
      return this._execCounterWithTtlIfNew();
    }

    const command = this._compileOperationCommand();
    const result = await this._executeCommand(command, { command: command[0] });

    if (this._ttl && !this._ifNew && this._isTtlApplicableAfterOperation(this._op.command)) {
      await this.applyTTL();
    }

    return result;
  }

  async get() {
    const value = await this._executeCommand(['GET', this.key], { command: 'GET' });
    if (this._parse !== 'json' || value == null) return value;

    try {
      return JSON.parse(asString(value));
    } catch (err) {
      throw this._error('CHAIN_JSON_PARSE_FAILED', 'JSON parse failed.', {
        command: 'GET',
        cause: err,
      });
    }
  }

  del() {
    return this._executeCommand(['DEL', this.key], { command: 'DEL' });
  }

  delete() {
    return this.del();
  }

  ttl() {
    return this._executeCommand(['TTL', this.key], { command: 'TTL' });
  }

  pttl() {
    return this._executeCommand(['PTTL', this.key], { command: 'PTTL' });
  }

  persist() {
    return this._executeCommand(['PERSIST', this.key], { command: 'PERSIST' });
  }

  touch() {
    return this._executeCommand(['TOUCH', this.key], { command: 'TOUCH' });
  }

  type() {
    return this._executeCommand(['TYPE', this.key], { command: 'TYPE' });
  }

  rename(newKey) {
    this._assertSameSlotIfNeeded(newKey, 'RENAME');
    return this._executeCommand(['RENAME', this.key, newKey], { command: 'RENAME' });
  }

  renameNX(newKey) {
    this._assertSameSlotIfNeeded(newKey, 'RENAMENX');
    return this._executeCommand(['RENAMENX', this.key, newKey], { command: 'RENAMENX' });
  }

  renameNx(newKey) {
    return this.renameNX(newKey);
  }

  applyTTL() {
    if (!this._ttl) {
      throw this._error('CHAIN_INVALID_TTL', 'No TTL option is configured.', {
        command: 'EXPIRE',
      });
    }

    const { mode, value } = this._ttl;

    if (mode === TTL_MODES.EX) return this._executeCommand(['EXPIRE', this.key, value], { command: 'EXPIRE' });
    if (mode === TTL_MODES.PX) return this._executeCommand(['PEXPIRE', this.key, value], { command: 'PEXPIRE' });
    if (mode === TTL_MODES.EXAT) return this._executeCommand(['EXPIREAT', this.key, value], { command: 'EXPIREAT' });
    if (mode === TTL_MODES.PXAT) return this._executeCommand(['PEXPIREAT', this.key, value], { command: 'PEXPIREAT' });

    throw this._error('CHAIN_INVALID_TTL', 'KEEPTTL cannot be applied as a standalone TTL command.', {
      command: 'EXPIRE',
      option: 'KEEPTTL',
    });
  }

  incr() {
    this._setOperation('INCR', [], { newValueWhenNew: 1 });
    return this;
  }

  incrBy(amount) {
    const n = toInteger(amount, 'CHAIN_INVALID_VALUE', this.key, 'INCRBY');
    this._setOperation('INCRBY', [n], { newValueWhenNew: n });
    return this;
  }

  incrByFloat(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) {
      throw this._error('CHAIN_INVALID_VALUE', 'incrByFloat(amount) expects a finite number.', {
        command: 'INCRBYFLOAT',
      });
    }
    this._setOperation('INCRBYFLOAT', [String(n)], { newValueWhenNew: n });
    return this;
  }

  decr() {
    this._setOperation('DECR', [], { newValueWhenNew: -1 });
    return this;
  }

  decrBy(amount) {
    const n = toInteger(amount, 'CHAIN_INVALID_VALUE', this.key, 'DECRBY');
    this._setOperation('DECRBY', [n], { newValueWhenNew: -n });
    return this;
  }

  append(value) {
    return this._executeCommand(['APPEND', this.key, value], { command: 'APPEND' });
  }

  strlen() {
    return this._executeCommand(['STRLEN', this.key], { command: 'STRLEN' });
  }

  getRange(start, end) {
    return this._executeCommand(['GETRANGE', this.key, start, end], { command: 'GETRANGE' });
  }

  setRange(offset, value) {
    return this._executeCommand(['SETRANGE', this.key, offset, value], { command: 'SETRANGE' });
  }

  hset(fieldOrObject, value = undefined) {
    const fields = value === undefined && typeof fieldOrObject === 'object' && !Buffer.isBuffer(fieldOrObject)
      ? flattenHash(fieldOrObject, this.key)
      : [fieldOrObject, value];

    return this._executeCommand(['HSET', this.key, ...fields], { command: 'HSET' });
  }

  hget(field) {
    return this._executeCommand(['HGET', this.key, field], { command: 'HGET' });
  }

  async hgetall() {
    const raw = await this._executeCommand(['HGETALL', this.key], { command: 'HGETALL' });
    return decodeHashResponse(raw);
  }

  hdel(...fields) {
    return this._executeCommand(['HDEL', this.key, ...fields], { command: 'HDEL' });
  }

  hexists(field) {
    return this._executeCommand(['HEXISTS', this.key, field], { command: 'HEXISTS' });
  }

  hincrBy(field, amount) {
    const n = toInteger(amount, 'CHAIN_INVALID_VALUE', this.key, 'HINCRBY');
    return this._executeCommand(['HINCRBY', this.key, field, n], { command: 'HINCRBY' });
  }

  hincrByFloat(field, amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) {
      throw this._error('CHAIN_INVALID_VALUE', 'hincrByFloat(field, amount) expects a finite number.', {
        command: 'HINCRBYFLOAT',
      });
    }
    return this._executeCommand(['HINCRBYFLOAT', this.key, field, String(n)], { command: 'HINCRBYFLOAT' });
  }

  slot() {
    return calculateSlot(this.key);
  }

  slotInfo() {
    return {
      key: this.key,
      slot: this.slot(),
    };
  }

  sameSlot(otherKey) {
    return calculateSlot(this.key) === calculateSlot(otherKey);
  }

  assertSameSlot(otherKey) {
    const a = calculateSlot(this.key);
    const b = calculateSlot(otherKey);

    if (a !== b) {
      throw this._error('CHAIN_CLUSTER_CROSS_SLOT', 'Keys do not hash to the same Redis Cluster slot.', {
        detail: { expectedSlot: a, actualSlot: b, otherKey },
      });
    }

    return this;
  }

  /**
   * SET key token PX/EX ttl NX.
   *
   * This is a small lock helper, not a full distributed lock system.
   */
  lock(token, options = {}) {
    const ttl = options.px != null
      ? { mode: TTL_MODES.PX, value: toInteger(options.px, 'CHAIN_INVALID_TTL', this.key, 'PX') }
      : { mode: TTL_MODES.EX, value: toInteger(options.ex || options.seconds || 30, 'CHAIN_INVALID_TTL', this.key, 'EX') };

    const command = ['SET', this.key, token, ttl.mode, ttl.value, 'NX'];
    return this._executeCommand(command, { command: 'SET' });
  }

  /**
   * Lua-based compare-and-delete unlock.
   *
   * Does not claim full Redlock/distributed-lock guarantees.
   */
  async unlock(token) {
    if (!this.client?.scripts || typeof this.client.scripts.define !== 'function' || typeof this.client.scripts.run !== 'function') {
      throw this._error('CHAIN_CLIENT_MISSING_SEND_COMMAND', 'unlock() requires client.scripts with define() and run().', {
        command: 'UNLOCK',
      });
    }

    const name = '__rawnode_chain_unlock_if_value';
    const lua = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

    this.client.scripts.define(name, lua, {
      keys: 1,
      description: 'RawNode fluent chain compare-and-delete unlock',
    });

    return this.client.scripts.run(name, 1, [this.key, token]);
  }

  /**
   * Race-aware get-or-set helper.
   *
   * Multiple callers may compute the factory concurrently. Only one SET NX wins.
   * Use app-level idempotency for expensive side effects.
   */
  async getOrSet(factory, options = {}) {
    const existing = await this.get();
    if (existing != null) return existing;

    const value = typeof factory === 'function' ? await factory() : factory;
    const setter = this.clone().reset().data(value).nx();

    if (options.json) setter.json(value);
    if (options.ex) setter.ex(options.ex);
    if (options.px) setter.px(options.px);
    if (options.keepTTL) setter.keepTTL();

    const result = await setter.save();
    if (result) return value;

    return this.get();
  }

  metrics() {
    return this._metrics
      ? { ...this._metrics }
      : { enabled: false };
  }

  _validateKey() {
    if (!isValidKey(this.key)) {
      throw this._error('CHAIN_INVALID_KEY', 'Redis key must be string, Buffer, Uint8Array, or ArrayBuffer.');
    }
  }

  _setValue(value, serializer) {
    if (value === undefined && !this.options.allowUndefined) {
      throw this._error('CHAIN_INVALID_VALUE', 'Value must not be undefined.', {
        command: 'SET',
      });
    }

    if (value === null && !this.options.allowNull) {
      throw this._error('CHAIN_INVALID_VALUE', 'Value must not be null.', {
        command: 'SET',
      });
    }

    this._value = value;
    this._serializer = serializer;
  }

  _setTTL(mode, value) {
    if (this._ttl && this._ttl.mode !== mode) {
      throw this._error('CHAIN_OPTION_CONFLICT', `${this._ttl.mode} conflicts with ${mode}.`, {
        command: 'SET',
        option: mode,
      });
    }

    this._ttl = { mode, value };
  }

  _setCondition(condition) {
    if (this._condition && this._condition !== condition) {
      throw this._error('CHAIN_OPTION_CONFLICT', `${this._condition} conflicts with ${condition}.`, {
        command: 'SET',
        option: condition,
      });
    }

    this._condition = condition;
  }

  _setOperation(command, args = [], meta = {}) {
    this._op = {
      command,
      args,
      newValueWhenNew: meta.newValueWhenNew,
    };
  }

  _compileSetCommand() {
    if (this._value === VALUE_MISSING) {
      throw this._error('CHAIN_MISSING_VALUE', '.data(value), .json(value), .text(value), .number(value), or .buffer(value) must be called before .save().', {
        command: 'SET',
      });
    }

    const args = ['SET', this.key, this._value];

    if (this._ttl) {
      if (this._ttl.mode === TTL_MODES.KEEPTTL) args.push('KEEPTTL');
      else args.push(this._ttl.mode, this._ttl.value);
    }

    if (this._condition) args.push(this._condition);
    if (this._getOld) args.push('GET');

    return args;
  }

  _compileOperationCommand() {
    if (!this._op) {
      throw this._error('CHAIN_INVALID_COMMAND', 'No operation is configured.', {
        command: 'EXEC',
      });
    }

    return [this._op.command, this.key, ...this._op.args];
  }

  _isCounterOperation(command) {
    return command === 'INCR' || command === 'INCRBY' || command === 'INCRBYFLOAT' || command === 'DECR' || command === 'DECRBY';
  }

  _isTtlApplicableAfterOperation(command) {
    return this._isCounterOperation(command);
  }

  async _execCounterWithTtlIfNew() {
    const command = this._op.command;
    const ttl = this._ttl;

    if (!this.client?.scripts || typeof this.client.scripts.define !== 'function' || typeof this.client.scripts.run !== 'function') {
      const result = await this._executeCommand(this._compileOperationCommand(), { command });
      if (Number(result) === Number(this._op.newValueWhenNew)) await this.applyTTL();
      return result;
    }

    const scriptName = '__rawnode_chain_counter_ttl_if_new';
    const lua = `
local existed = redis.call("EXISTS", KEYS[1])
local result
if ARGV[1] == "INCR" or ARGV[1] == "DECR" then
  result = redis.call(ARGV[1], KEYS[1])
else
  result = redis.call(ARGV[1], KEYS[1], ARGV[2])
end
if existed == 0 then
  if ARGV[3] == "EX" then redis.call("EXPIRE", KEYS[1], ARGV[4]) end
  if ARGV[3] == "PX" then redis.call("PEXPIRE", KEYS[1], ARGV[4]) end
  if ARGV[3] == "EXAT" then redis.call("EXPIREAT", KEYS[1], ARGV[4]) end
  if ARGV[3] == "PXAT" then redis.call("PEXPIREAT", KEYS[1], ARGV[4]) end
end
return result
`;

    this.client.scripts.define(scriptName, lua, {
      keys: 1,
      description: 'RawNode fluent chain counter + TTL-if-new',
    });

    const amount = this._op.args.length ? this._op.args[0] : '';
    return this.client.scripts.run(scriptName, 1, [this.key, command, amount, ttl.mode, ttl.value]);
  }

  async _executeCommand(command, meta = {}) {
    this._assertClient();
    const started = this.options.observable || this._metrics ? nowMs() : 0;
    const commandName = String(meta.command || command[0]).toUpperCase();

    this._emit('command', {
      command: commandName,
      argsPreview: redactCommand(command),
      slot: this._safeSlot(),
    });

    try {
      if (this._metrics) this._metrics.commands++;

      const result = await this.client.sendCommand(command);

      if (this._metrics) this._metrics.successes++;

      this._emit('success', {
        command: commandName,
        argsPreview: redactCommand(command),
        durationMs: started ? nowMs() - started : undefined,
        ok: true,
        slot: this._safeSlot(),
      });

      return result;
    } catch (err) {
      if (this._metrics) this._metrics.errors++;

      this._emit('error', {
        command: commandName,
        argsPreview: redactCommand(command),
        durationMs: started ? nowMs() - started : undefined,
        ok: false,
        errorCode: err?.code,
        slot: this._safeSlot(),
      });

      throw err;
    }
  }

  _assertClient() {
    if (!this.client || typeof this.client.sendCommand !== 'function') {
      throw this._error('CHAIN_CLIENT_MISSING_SEND_COMMAND', 'KeyMutationChain requires a client with sendCommand(args).');
    }
  }

  _assertSameSlotIfNeeded(otherKey, command) {
    if (!this.options.validateClusterKeys) return;
    try {
      this.assertSameSlot(otherKey);
    } catch (err) {
      if (err instanceof KeyMutationChainError) {
        err.command = command;
      }
      throw err;
    }
  }

  _safeSlot() {
    try {
      return this.slot();
    } catch {
      return undefined;
    }
  }

  _emit(name, payload) {
    if (!this.options.observable && !this.options.observer) return;

    const fullName = `chain:${name}`;
    const safePayload = {
      key: this.key,
      ...payload,
    };

    const observer = this.options.observer;
    if (observer && typeof observer === 'object') {
      const fn = observer[name] || observer[fullName];
      if (typeof fn === 'function') {
        try { fn(safePayload); } catch {}
      }
    } else if (typeof observer === 'function') {
      try { observer(fullName, safePayload); } catch {}
    }

    if (this.client && typeof this.client.listeners === 'function') {
      const listeners = this.client.listeners(fullName);
      for (const listener of listeners) {
        try { listener(safePayload); } catch {}
      }
    }
  }

  _error(code, message, extra = {}) {
    const err = new KeyMutationChainError(message, {
      code,
      key: this.key,
      ...extra,
    });

    if (this._metrics) this._metrics.validationErrors++;

    this._emit('validation-error', {
      command: extra.command,
      errorCode: code,
      ok: false,
      slot: this._safeSlot(),
    });

    return err;
  }
}


```
