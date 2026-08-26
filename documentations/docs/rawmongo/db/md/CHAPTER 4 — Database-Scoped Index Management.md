# **RawMongo — Db (Database) Documentation**

## **CHAPTER 4 — Database-Scoped Index Management**

*(Production-Grade, Enterprise-Level Documentation)*

---

This chapter covers the `Db` methods that manage indexes by collection name: `createIndex()`, `createIndexes()`, `dropIndex()`, `dropIndexes()`, `listIndexes()`, and `indexInformation()`. These are database-scoped convenience methods that build index commands locally and send them through `Db.command()`. The two most important implementation details are: `createIndexes()` mutates missing `name` fields onto the original spec objects, and `listIndexes()` only returns `cursor.firstBatch`, not a fully iterated index cursor.

# **1. What These Methods Are For**

`Db` exposes index helpers so you can work at the database layer without first creating a `Collection` wrapper.

| Use `Db` index helpers when…                    | Prefer something else when…                                     | Why                                                                         |
| ----------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------- |
| You already have a `Db` and a collection name   | You already have a `Collection` instance                        | `Collection` index methods in the provided implementation simply proxy here |
| You want a direct database-level command helper | You need exact execution options such as `session`              | `Db.command()` is the safer low-level entry point for that                  |
| You want a quick list of raw index documents    | You need complete cursor iteration across multiple batches      | `listIndexes()` only returns `firstBatch`                                   |
| You want a simple normalized map of index keys  | You need full metadata such as all server-returned index fields | `indexInformation()` is intentionally lossy                                 |

> Note
> In the provided `Collection` implementation, collection-level index helpers are thin proxies to these `Db` methods. For example, `collection.createIndexes(specs, options)` calls `db.createIndexes(collection.collectionName, specs, options)`.

# **2. Mental Model**

These helpers do not hold any index state in memory. They build command documents, send them through the connected client, and return either the raw server reply or a small transformation of that reply.

## **2.1 Command flow**

```text
db.createIndex('users', { email: 1 }, { name: 'email_1' })
        │
        ▼
db.createIndexes('users', [{ key: { email: 1 }, name: 'email_1' }])
        │
        ├─ if spec.name is missing, generate one from spec.key
        │
        ▼
db.command({ createIndexes: 'users', indexes: [...] })
        │
        ▼
client.executeCommand(databaseName, cmd, {})
        │
        ▼
raw server reply
```

## **2.2 Read path**

```text
db.indexInformation('users')
        │
        ▼
db.listIndexes('users')
        │
        ▼
db.command({ listIndexes: 'users', ...options })
        │
        ▼
res.cursor?.firstBatch || []
        │
        ▼
{ [indexName]: Object.entries(index.key) }
```

## **2.3 What is local vs networked**

| Method               | Local work                                   | Server round trip | Return shape                            |
| -------------------- | -------------------------------------------- | ----------------- | --------------------------------------- |
| `createIndex()`      | Wraps one key spec into one index spec       | Yes               | Raw reply from `createIndexes` command  |
| `createIndexes()`    | Generates missing names and mutates specs    | Yes               | Raw reply                               |
| `dropIndex()`        | Builds command document                      | Yes               | Raw reply                               |
| `dropIndexes()`      | Delegates to `dropIndex(..., '*')`           | Yes               | Raw reply                               |
| `listIndexes()`      | Builds command document                      | Yes               | Raw `firstBatch` array only             |
| `indexInformation()` | Calls `listIndexes()` and reshapes each item | Yes               | Object map of index names to key tuples |

# **3. Index API at a Glance**

| Member                                                    | Kind   | Purpose                                        | Returns             | Stable?  |
| --------------------------------------------------------- | ------ | ---------------------------------------------- | ------------------- | -------- |
| `createIndex(collectionName, indexSpec, options = {})`    | Method | Create one index through a single wrapped spec | `Promise<object>`   | ✅ Public |
| `createIndexes(collectionName, indexSpecs, options = {})` | Method | Create multiple indexes in one command         | `Promise<object>`   | ✅ Public |
| `dropIndex(collectionName, indexName, options = {})`      | Method | Drop one named index                           | `Promise<object>`   | ✅ Public |
| `dropIndexes(collectionName, options = {})`               | Method | Drop all indexes via `'*'` sentinel            | `Promise<object>`   | ✅ Public |
| `listIndexes(collectionName, options = {})`               | Method | Return raw index documents from `firstBatch`   | `Promise<object[]>` | ✅ Public |
| `indexInformation(collectionName, options = {})`          | Method | Return a reduced name-to-key map               | `Promise<object>`   | ✅ Public |

# **4. Public API Reference**

## **4.1 `createIndex(collectionName, indexSpec, options = {})`**

### **Signature**

```js
db.createIndex(collectionName, indexSpec, options = {})
```

### **Parameters**

| Parameter        | Type     | Required | Default | Meaning                                            |
| ---------------- | -------- | -------- | ------- | -------------------------------------------------- |
| `collectionName` | `string` | Yes      | —       | Target collection name                             |
| `indexSpec`      | `object` | Yes      | —       | The key document for a single index                |
| `options`        | `object` | No       | `{}`    | Spread into the single generated index spec object |

### **Exact implementation behavior**

`createIndex()` does **not** send a dedicated `createIndex` command. It transforms your call into a one-element `createIndexes()` call:

```js
return this.createIndexes(collectionName, [{ key: indexSpec, ...options }]);
```

That means:

* `options` becomes part of the **single index spec object**.
* `createIndex()` does **not** pass anything into the third `options` parameter of `createIndexes()`.
* There is no separate execution-options path from `createIndex()`.

### **Returns**

A raw reply from the underlying `createIndexes` command.

RawMongo does not normalize the result.

### **Side effects**

Creates one server-side index if the command succeeds.

### **State changes**

* No mutation on the `Db` instance.
* No mutation on the `indexSpec` argument itself by `createIndex()`.
* A temporary wrapped spec object is created and may receive a generated `name` inside `createIndexes()`.

### **Emitted events**

None.

### **Throws / errors**

* Throws if the underlying client is not connected.
* Propagates server/protocol errors unchanged.
* Because `createIndexes()` performs name generation when `name` is absent, invalid or missing `key` data can fail locally before the command is sent.

### **Cleanup / resource lifecycle**

Connection acquisition and release are handled by `MongoClient.executeCommand()`.

### **Runtime environment**

Same driver runtime as the rest of RawMongo’s database layer.

### **Example — create one named index**

```js
import { MongoClient } from '#rawmongo';

const client = await new MongoClient('mongodb://127.0.0.1:27017/app').connect();
const db = client.db();

await db.createIndex('users', { email: 1 }, { name: 'email_1' });

await client.close();
```

### **Example — let RawMongo generate the name**

```js
await db.createIndex('users', { email: 1 });
```

With the current implementation, the generated name is built from the key document and would be `email_1` for this example.

> Warning
> Do not treat `createIndex(..., options)` as a way to pass execution options like `session`. Those keys are merged into the single index spec object, not passed separately to the client.

---

## **4.2 `createIndexes(collectionName, indexSpecs, options = {})`**

### **Signature**

```js
db.createIndexes(collectionName, indexSpecs, options = {})
```

### **Parameters**

| Parameter        | Type       | Required | Default | Meaning                          |
| ---------------- | ---------- | -------- | ------- | -------------------------------- |
| `collectionName` | `string`   | Yes      | —       | Target collection name           |
| `indexSpecs`     | `object[]` | Yes      | —       | Array of index spec objects      |
| `options`        | `object`   | No       | `{}`    | Spread into the command document |

### **Exact implementation behavior**

The method transforms the provided `indexSpecs` array like this:

```js
const indexes = indexSpecs.map(spec => {
  if (!spec.name) {
    spec.name = Object.entries(spec.key)
      .map(([k, v]) => `${k}_${v}`)
      .join('_');
  }
  return spec;
});
```

Then it sends:

```js
const cmd = {
  createIndexes: collectionName,
  indexes: indexes,
  ...options
};
return this.command(cmd);
```

### **Confirmed consequences**

| Behavior                              | Confirmed effect                                                              |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| Missing `name`                        | RawMongo generates one from `spec.key`                                        |
| Original spec objects                 | Mutated in place when `name` is added                                         |
| Third `options` parameter             | Merged into the command document                                              |
| Overlapping command keys in `options` | Can override `createIndexes` or `indexes` because `...options` is spread last |

### **Returns**

A raw reply from the server’s `createIndexes` command.

### **Side effects**

Creates one or more server-side indexes if the command succeeds.

### **State changes**

* No mutation on the `Db` instance.
* **Yes**, mutation on the original spec objects when `name` is missing.

### **Emitted events**

None.

### **Throws / errors**

* Throws if the client is not connected.
* Propagates server/protocol errors unchanged.
* If a spec is missing `name` and `spec.key` is not suitable for `Object.entries(spec.key)`, name generation can throw locally before the server call.

### **Cleanup / resource lifecycle**

Connection acquisition and release are handled by the client.

### **Runtime environment**

Same driver runtime as the rest of `Db`.

### **Example — create multiple indexes in one call**

```js
const specs = [
  { key: { email: 1 }, name: 'email_1' },
  { key: { createdAt: -1 } }
];

await db.createIndexes('users', specs);

console.log(specs);
// The second spec now has a generated name in the current implementation.
```

### **Example — preserve your original spec array**

```js
const originalSpecs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 } }
];

const specsForRawMongo = originalSpecs.map(spec => ({ ...spec }));

await db.createIndexes('users', specsForRawMongo);

console.log(originalSpecs);    // unchanged
console.log(specsForRawMongo); // may now include generated names
```

> Warning
> `createIndexes()` mutates the original spec objects. If you reuse those objects elsewhere, clone them first.

---

## **4.3 `dropIndex(collectionName, indexName, options = {})`**

### **Signature**

```js
db.dropIndex(collectionName, indexName, options = {})
```

### **Parameters**

| Parameter        | Type     | Required | Default | Meaning                          |
| ---------------- | -------- | -------- | ------- | -------------------------------- |
| `collectionName` | `string` | Yes      | —       | Target collection name           |
| `indexName`      | `string` | Yes      | —       | The index name to drop           |
| `options`        | `object` | No       | `{}`    | Spread into the command document |

### **Exact implementation behavior**

The command is built as:

```js
const cmd = {
  dropIndexes: collectionName,
  index: indexName,
  ...options
};
return this.command(cmd);
```

### **Returns**

A raw reply from the server’s `dropIndexes` command.

### **Side effects**

Drops one server-side index if the command succeeds.

### **State changes**

None on the `Db` instance.

### **Emitted events**

None.

### **Throws / errors**

* Throws if the client is not connected.
* Propagates server/protocol errors unchanged.

### **Cleanup / resource lifecycle**

Handled by the client.

### **Runtime environment**

Same driver runtime as the rest of `Db`.

### **Example**

```js
await db.dropIndex('users', 'email_1');
```

> Warning
> Because `...options` is spread last, an `options.index` value overrides the `indexName` argument.

---

## **4.4 `dropIndexes(collectionName, options = {})`**

### **Signature**

```js
db.dropIndexes(collectionName, options = {})
```

### **Parameters**

| Parameter        | Type     | Required | Default | Meaning                      |
| ---------------- | -------- | -------- | ------- | ---------------------------- |
| `collectionName` | `string` | Yes      | —       | Target collection name       |
| `options`        | `object` | No       | `{}`    | Forwarded into `dropIndex()` |

### **Exact implementation behavior**

This method is only a convenience alias:

```js
return this.dropIndex(collectionName, '*', options);
```

### **Returns**

A raw reply from the `dropIndexes` command.

### **Side effects**

Drops all indexes for the collection if the effective command still contains `index: '*'`.

### **State changes**

None on `Db`.

### **Emitted events**

None.

### **Throws / errors**

Same as `dropIndex()`.

### **Cleanup / resource lifecycle**

Handled by the client.

### **Runtime environment**

Same driver runtime as the rest of `Db`.

### **Example**

```js
await db.dropIndexes('users');
```

> Warning
> Because `dropIndexes()` delegates to `dropIndex(collectionName, '*', options)`, an `options.index` field can override `'*'` and change the behavior from “drop all” to “drop one specific index”.

---

## **4.5 `listIndexes(collectionName, options = {})`**

### **Signature**

```js
db.listIndexes(collectionName, options = {})
```

### **Parameters**

| Parameter        | Type     | Required | Default | Meaning                                        |
| ---------------- | -------- | -------- | ------- | ---------------------------------------------- |
| `collectionName` | `string` | Yes      | —       | Target collection name                         |
| `options`        | `object` | No       | `{}`    | Spread into the `listIndexes` command document |

### **Exact implementation behavior**

The method sends:

```js
const cmd = {
  listIndexes: collectionName,
  ...options
};
const res = await this.command(cmd);
return res.cursor?.firstBatch || [];
```

### **Returns**

A raw array of index documents from `res.cursor.firstBatch`, or `[]` if that path is missing.

### **Important limitation**

This method does **not** iterate the cursor beyond `firstBatch`.

If the server returns additional batches for `listIndexes`, this method ignores them.

### **Side effects**

Read-only command execution only.

### **State changes**

None on `Db`.

### **Emitted events**

None.

### **Throws / errors**

* Throws if the client is not connected.
* Propagates server/protocol errors unchanged.

### **Cleanup / resource lifecycle**

Handled by the client.

### **Runtime environment**

Same driver runtime as the rest of `Db`.

### **Example — inspect raw index documents**

```js
const rawIndexes = await db.listIndexes('users');

console.dir(rawIndexes, { depth: null });
```

> Note
> Use `listIndexes()` when you need the server’s raw index metadata. Use `indexInformation()` only when you want a reduced key map.

---

## **4.6 `indexInformation(collectionName, options = {})`**

### **Signature**

```js
db.indexInformation(collectionName, options = {})
```

### **Parameters**

| Parameter        | Type     | Required | Default | Meaning                           |
| ---------------- | -------- | -------- | ------- | --------------------------------- |
| `collectionName` | `string` | Yes      | —       | Target collection name            |
| `options`        | `object` | No       | `{}`    | Passed through to `listIndexes()` |

### **Exact implementation behavior**

The method is implemented as:

```js
const indexes = await this.listIndexes(collectionName, options);
const info = {};
for (const idx of indexes) {
  info[idx.name] = Object.entries(idx.key);
}
return info;
```

### **Returns**

An object map shaped like:

```js
{
  [indexName]: [[fieldName, directionOrValue], ...]
}
```

### **Confirmed consequences**

| Behavior              | Effect                                                     |
| --------------------- | ---------------------------------------------------------- |
| Source data           | Comes entirely from `listIndexes()`                        |
| Batch limitation      | Inherits the `firstBatch`-only behavior of `listIndexes()` |
| Metadata preservation | None beyond `idx.name` and `idx.key`                       |
| Key ordering          | Follows `Object.entries(idx.key)` order                    |

### **Side effects**

Read-only command execution only.

### **State changes**

None on `Db`.

### **Emitted events**

None.

### **Throws / errors**

Same as `listIndexes()`.

### **Cleanup / resource lifecycle**

Handled by the client.

### **Runtime environment**

Same driver runtime as the rest of `Db`.

### **Example — get a reduced key map**

```js
const info = await db.indexInformation('users');

console.log(info);
// Example structure:
// {
//   email_1: [['email', 1]]
// }
```

> Warning
> `indexInformation()` is a lossy projection. It discards every index field except `name` and `key`.

# **5. Options and Behavior Deep Dive**

The `options` parameter does not mean the same thing for every method in this chapter.

| Method               | Where `options` goes                | Mutates caller data?               | Safe for separate execution options? | Notes                                                               |
| -------------------- | ----------------------------------- | ---------------------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| `createIndex()`      | Into the single index spec object   | No mutation on `indexSpec` itself  | ❌ No                                 | Internally calls `createIndexes()` without passing a third argument |
| `createIndexes()`    | Into the command document           | ✅ Yes, may add `name` to each spec | ❌ No                                 | `...options` is spread after `indexes`                              |
| `dropIndex()`        | Into the command document           | No                                 | ❌ No                                 | `options.index` can override `indexName`                            |
| `dropIndexes()`      | Into `dropIndex(..., '*', options)` | No                                 | ❌ No                                 | `options.index` can override `'*'`                                  |
| `listIndexes()`      | Into the command document           | No                                 | ❌ No                                 | Returns `firstBatch` only                                           |
| `indexInformation()` | Passed to `listIndexes()`           | No                                 | ❌ No                                 | Same limitations as `listIndexes()`                                 |

## **5.1 Override hazards**

Because most of these helpers build a command and then spread `...options` last, conflicting keys in `options` override the generated command fields.

| Method            | Generated field that can be overridden |
| ----------------- | -------------------------------------- |
| `createIndexes()` | `createIndexes`, `indexes`             |
| `dropIndex()`     | `dropIndexes`, `index`                 |
| `listIndexes()`   | `listIndexes`                          |

This is a direct consequence of the object spread order in the source.

## **5.2 Session-aware index commands**

None of the index convenience helpers in this chapter pass a second execution-options object into `client.executeCommand()`. If you need a session-aware or transaction-aware index command, use `db.command()` directly.

### **Example — session-aware createIndexes**

```js
const session = client.startSession();

try {
  await db.command({
    createIndexes: 'users',
    indexes: [
      { key: { email: 1 }, name: 'email_1' }
    ]
  }, { session });
} finally {
  session.endSession();
}
```

# **6. Relevant Recipes**

## **6.1 Create one index without first creating a `Collection` wrapper**

```js
const db = client.db('app');

await db.createIndex('users', { email: 1 }, { name: 'email_1' });
```

Use this when your code is already database-oriented and you do not need a `Collection` object.

## **6.2 Batch-create multiple indexes in one round trip**

```js
await db.createIndexes('users', [
  { key: { email: 1 }, name: 'email_1' },
  { key: { createdAt: -1 }, name: 'createdAt_-1' }
]);
```

This avoids multiple command round trips.

## **6.3 Clone spec objects before calling `createIndexes()`**

```js
const reusableSpecs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 } }
];

await db.createIndexes(
  'users',
  reusableSpecs.map(spec => ({ ...spec }))
);
```

Use this when you do not want RawMongo to add generated `name` fields onto your reusable objects.

## **6.4 Use raw metadata when you need more than key names**

```js
const rawIndexes = await db.listIndexes('users');
const reducedInfo = await db.indexInformation('users');

console.log(rawIndexes);
console.log(reducedInfo);
```

Use `listIndexes()` when you need the full index documents returned in `firstBatch`. Use `indexInformation()` when you only need a small name-to-key map.

## **6.5 Drop all indexes intentionally**

```js
await db.dropIndexes('users');
```

Use this only when “all indexes” is truly intended. Be careful not to pass an overriding `options.index`.

# **7. Performance Characteristics and Optimization Guidance**

## **7.1 Round-trip behavior**

| Pattern                                          | Round trips          | Better alternative                                         |
| ------------------------------------------------ | -------------------- | ---------------------------------------------------------- |
| Repeated `createIndex()` calls                   | One command per call | Use one `createIndexes()` call with multiple specs         |
| `listIndexes()` followed by `indexInformation()` | Two commands         | If you already have raw docs, transform them once yourself |
| `indexInformation()` alone                       | One command          | Fine when the reduced map is all you need                  |

## **7.2 Local work**

| Method               | Local cost                                                         |
| -------------------- | ------------------------------------------------------------------ |
| `createIndex()`      | Wrap one spec object                                               |
| `createIndexes()`    | Iterate every spec and maybe every key to build a generated name   |
| `listIndexes()`      | Minimal local work beyond `firstBatch` extraction                  |
| `indexInformation()` | Iterates returned docs and runs `Object.entries(idx.key)` for each |

## **7.3 Practical guidance**

* Prefer `createIndexes()` over multiple `createIndex()` calls when creating several indexes.
* Provide explicit `name` fields when you want stable caller-owned spec objects and want to avoid RawMongo’s mutation path.
* Use `listIndexes()` instead of `indexInformation()` when you need metadata beyond names and key tuples.
* Do not assume `listIndexes()` is complete for very large index sets, because the implementation stops at `cursor.firstBatch`.

# **8. Troubleshooting Matrix**

| Symptom                                                                              | Likely cause                                                             | How to confirm                                                                           | Fix                                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `createIndex()` did not honor a `session` field the way you expected                 | `createIndex()` folds `options` into the single index spec object        | Compare the source behavior: it calls `createIndexes(collection, [{ key, ...options }])` | Use `db.command({ createIndexes: ... }, { session })`            |
| Your original `indexSpecs` array now contains `name` fields                          | `createIndexes()` mutates each spec when `name` is missing               | Log the array before and after the call                                                  | Clone spec objects before passing them in                        |
| `indexInformation()` is missing fields you expected                                  | It only keeps `idx.name` and `idx.key`                                   | Compare `await db.listIndexes(name)` with `await db.indexInformation(name)`              | Use `listIndexes()` for raw metadata                             |
| `listIndexes()` returned fewer indexes than expected                                 | The implementation only returns `cursor.firstBatch`                      | Inspect the method implementation or compare against a lower-level manual command flow   | Use a lower-level command path if you need full cursor iteration |
| `dropIndexes()` did not drop all indexes                                             | An overriding `options.index` value replaced `'*'`                       | Inspect the `options` object you passed                                                  | Call `dropIndexes(collectionName)` without conflicting keys      |
| A local exception happens before the server command is sent during `createIndexes()` | Missing/invalid `spec.key` while RawMongo is generating a missing `name` | Reproduce with a spec that has no `name`                                                 | Provide a valid `key` or provide an explicit `name`              |
| `Client must be connected before running operations`                                 | The underlying `MongoClient` is not connected                            | Check whether `await client.connect()` ran successfully                                  | Connect the client before using these methods                    |

# **9. Security, Safety, and Compatibility Notes**

## **9.1 Forwarded command fields**

These helpers forward user-provided objects directly into index specs or command documents. RawMongo does not validate or sanitize them in this file.

> Warning
> Do not build `indexSpecs` or command-shaping `options` from untrusted input without your own validation.

## **9.2 Server feature assumptions**

This module assumes the target server accepts the commands it sends:

* `createIndexes`
* `dropIndexes`
* `listIndexes`

RawMongo does not perform feature detection or compatibility negotiation in this file.

## **9.3 Current-implementation details vs stable intent**

| Topic                                                           | Status                           | Notes                                                                                         |
| --------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------- |
| Index helpers exist and are public                              | ✅ Confirmed                      | Stable surface of `Db`                                                                        |
| `createIndexes()` mutates missing names onto caller-owned specs | ✅ Confirmed                      | Publicly observable current behavior                                                          |
| `listIndexes()` returns only `firstBatch`                       | ✅ Confirmed                      | Publicly observable current behavior                                                          |
| Exact fallback name-generation format                           | ⚠️ Current implementation detail | Observable today, but it is generated by RawMongo code rather than negotiated with the server |

# **10. Confirmed Implementation Notes**

| Behavior                                                                          | Status      | Why it matters                                             |             |                                    |
| --------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------- | ----------- | ---------------------------------- |
| `createIndex()` is a wrapper over `createIndexes()`                               | ✅ Confirmed | Explains why its `options` become spec fields              |             |                                    |
| `createIndexes()` mutates original spec objects by adding `name`                  | ✅ Confirmed | Caller-visible side effect                                 |             |                                    |
| Generated names are built from `Object.entries(spec.key)` joined with underscores | ✅ Confirmed | Explains names like `email_1` or `a_1_b_-1`                |             |                                    |
| `dropIndexes()` delegates to `dropIndex(collectionName, '*', options)`            | ✅ Confirmed | Important for “drop all” semantics                         |             |                                    |
| `listIndexes()` returns only `res.cursor?.firstBatch                              |             | []`                                                        | ✅ Confirmed | Large result sets may be truncated |
| `indexInformation()` discards all fields except `name` and `key`                  | ✅ Confirmed | It is intentionally lossy                                  |             |                                    |
| None of the methods in this chapter emit events or mutate the `Db` instance       | ✅ Confirmed | These are command helpers, not long-lived stateful objects |             |                                    |

Reply: “Begin Chapter 5” to continue.
