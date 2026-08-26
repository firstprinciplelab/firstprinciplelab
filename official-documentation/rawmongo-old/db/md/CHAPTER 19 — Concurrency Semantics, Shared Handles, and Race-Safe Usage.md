# **RawMongo — Db (Database) Documentation**

## **CHAPTER 19 — Concurrency Semantics, Shared Handles, and Race-Safe Usage**

*(Production-Grade, Enterprise-Level Documentation)*

---

`Db` is safe to share as a lightweight wrapper because it does not keep per-operation state. The concurrency risks around `Db` come from adjacent resources: the shared `MongoClient` pool, mutable caller-owned inputs, sessions, cursors, change streams, and command documents passed by reference. This chapter documents how `Db` behaves when multiple operations run at once, which values are safe to reuse, and which objects should be treated as single-consumer or mutable.

# **1. Concurrency Model at a Glance**

`Db` itself is mostly immutable after construction.

```text
shared Db instance
   │
   ├── concurrent db.command(...) calls
   │        └── each call delegates to MongoClient.executeCommand(...)
   │
   ├── concurrent db.collection(...) calls
   │        └── each call creates a fresh Collection wrapper
   │
   ├── concurrent db.aggregate(...) cursors
   │        └── each cursor owns its own execution state
   │
   └── concurrent db.watch(...) streams
            └── each stream owns its own cursor/resume state
```

## **1.1 What is safe to share**

| Object / value                     | Safe to share concurrently? | Reason                                          |
| ---------------------------------- | --------------------------- | ----------------------------------------------- |
| `Db` instance                      | ✅ Usually                   | It stores database identity and delegates work  |
| `MongoClient`                      | ✅ Intended                  | It owns the shared pool                         |
| `Collection` wrapper               | ✅ Usually                   | It mostly delegates through its `Db` and client |
| `Admin` wrapper                    | ✅ Usually                   | It delegates through its parent `Db` and client |
| immutable command documents        | ✅ If not mutated elsewhere  | `Db.command()` forwards the object you provide  |
| explicit collection/database names | ✅ If fixed strings          | `Db` does not mutate them                       |

## **1.2 What should not be shared casually**

| Object / value                                            | Concurrency risk                                            | Safer pattern                                               |
| --------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------- |
| `indexSpecs` array passed to `createIndexes()`            | Specs can be mutated in place by adding `name`              | Clone before passing                                        |
| `AggregationCursor`                                       | Cursor has mutable batch/id/closed state                    | One consumer per cursor                                     |
| `ChangeStream`                                            | Stream has mutable cursor/resumeToken/closed state          | One consumption mode per stream                             |
| `ClientSession`                                           | Session has mutable transaction lifecycle state             | Use deliberately; avoid accidental shared transaction state |
| helper `options` objects from untrusted or shared sources | May become command fields and override generated fields     | Build small allowlisted objects                             |
| command documents reused and mutated elsewhere            | Command shape may change between construction and execution | Create fresh command objects per operation                  |

> Warning
> Sharing a `Db` is different from sharing a cursor or stream. `Db` is a stateless wrapper; cursors and streams are stateful execution objects.

# **2. Shared `Db` Handles**

A `Db` instance contains:

* `client`
* `databaseName`
* `options`
* `readPreference`
* `readConcern`
* `writeConcern`

After construction, normal methods do not mutate those fields.

## **2.1 Safe shared use**

```js
const db = client.db('app');

await Promise.all([
  db.command({ ping: 1 }),
  db.stats(),
  db.getCollectionNames()
]);
```

Each operation routes independently through the shared `MongoClient`.

## **2.2 What actually coordinates concurrency**

`Db` does not coordinate concurrent calls. Coordination happens below it:

```text
Db method
   │
   ▼
MongoClient.executeCommand(...)
   │
   ▼
ConnectionPool.acquire()
```

So under concurrency, pool sizing and workload shape matter more than `Db` state.

## **2.3 Do not mutate public fields during use**

The fields are visible, but the module does not provide mutation-safe setters.

### **Avoid**

```js
db.databaseName = 'other';

await Promise.all([
  db.command({ ping: 1 }),
  db.command({ dbStats: 1 })
]);
```

### **Prefer**

```js
const appDb = client.db('app');
const otherDb = client.db('other');
```

> Note
> The source does not freeze `Db` instances. Treat fields like `databaseName` and `client` as internal state even though they are publicly visible JavaScript properties.

# **3. Concurrent Wrapper Creation**

Wrapper factories are local and uncached.

```js
const a = db.collection('users');
const b = db.collection('users');

console.log(a === b); // false
```

## **3.1 Practical consequence**

It is safe to create wrappers in concurrent paths:

```js
async function getUser(email) {
  return db.collection('users').findOne({ email });
}

async function getOrder(id) {
  return db.collection('orders').findOne({ id });
}

const [user, order] = await Promise.all([
  getUser('alice@example.com'),
  getOrder('ord_1')
]);
```

The wrappers are separate objects, but they share the same `Db` and client.

## **3.2 Object identity is not a cache key**

Because each call creates a fresh wrapper, avoid code that depends on wrapper identity.

### **Avoid**

```js
const seen = new WeakSet();

seen.add(db.collection('users'));

console.log(seen.has(db.collection('users'))); // false
```

### **Prefer**

Use stable string keys:

```js
const key = `${db.getName()}.users`;
```

# **4. Concurrent Commands**

`Db.command()` is the cleanest concurrent command path because it forwards execution options separately.

```js
await Promise.all([
  db.command({ ping: 1 }),
  db.command({ dbStats: 1 }),
  db.command({ listCollections: 1 })
]);
```

## **4.1 Command object ownership**

`Db.command()` forwards the command object to the client. The adjacent client clones it before adding `$db`, but application code should still treat command documents as operation-owned.

### **Safer**

```js
function pingCommand() {
  return { ping: 1 };
}

await Promise.all([
  db.command(pingCommand()),
  db.command(pingCommand())
]);
```

### **Risky**

```js
const command = { ping: 1 };

const first = db.command(command);

command.ping = 0;
command.dbStats = 1;

const second = db.command(command);

await Promise.all([first, second]);
```

The exact timing depends on when each call reaches the client path. Fresh command objects are easier to reason about.

## **4.2 Convenience helpers under concurrency**

Convenience helpers build new command objects internally, so the command document itself is local to the call.

```js
await Promise.all([
  db.stats(),
  db.getCollectionInfos(),
  db.listCommands()
]);
```

The main concurrency risk is not internal command object reuse. It is shared input passed into helpers, especially `options` and index specs.

# **5. Shared Options Objects**

Many helpers spread `options` into command documents.

```js
await db.createCollection('events', options);
```

If the same `options` object is mutated by another path, the effective command can become hard to reason about.

## **5.1 Prefer immutable or fresh options**

```js
function createOptions() {
  return { capped: true, size: 1048576 };
}

await Promise.all([
  db.createCollection('events_a', createOptions()),
  db.createCollection('events_b', createOptions())
]);
```

## **5.2 Avoid shared mutable options**

```js
const options = { capped: true, size: 1048576 };

const a = db.createCollection('events_a', options);

options.create = 'unexpected_name';

const b = db.createCollection('events_b', options);

await Promise.all([a, b]);
```

Because helper options can override generated command fields, shared mutable options are especially risky.

# **6. Concurrent Index Creation and Spec Mutation**

`createIndexes()` mutates index spec objects when `name` is missing.

```js
if (!spec.name) {
  spec.name = Object.entries(spec.key)
    .map(([k, v]) => `${k}_${v}`)
    .join('_');
}
```

## **6.1 Concurrency hazard**

If two concurrent operations share the same spec array, both observe and mutate the same objects.

### **Avoid**

```js
const specs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 } }
];

await Promise.all([
  db.createIndexes('users', specs),
  db.createIndexes('customers', specs)
]);
```

After either call starts, `specs` may be changed in place.

## **6.2 Race-safe pattern**

Clone the spec objects per operation.

```js
const baseSpecs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 } }
];

function cloneSpecs(specs) {
  return specs.map(spec => ({
    ...spec,
    key: { ...spec.key }
  }));
}

await Promise.all([
  db.createIndexes('users', cloneSpecs(baseSpecs)),
  db.createIndexes('customers', cloneSpecs(baseSpecs))
]);
```

## **6.3 Best pattern: provide explicit names**

```js
const specs = [
  { key: { email: 1 }, name: 'email_1' },
  { key: { createdAt: -1 }, name: 'createdAt_-1' }
];

await db.createIndexes('users', specs);
```

Explicit names avoid the generated-name mutation path.

# **7. Concurrent Sessions**

Sessions are created by `MongoClient`, not `Db`.

```js
const session = client.startSession();
```

A session object has mutable state:

* `hasEnded`
* `inTransaction`
* `txnNumber`
* `isStartingTransaction`

## **7.1 Safe simple use**

For ordinary non-transactional command execution, pass the session deliberately and end it when done.

```js
const session = client.startSession();

try {
  await db.command({ ping: 1 }, { session });
} finally {
  session.endSession();
}
```

## **7.2 Transaction state is not just an option**

When a session is in a transaction, the client injects transaction fields into commands. That state changes as commands are sent.

### **Avoid accidental concurrent transaction use**

```js
const session = client.startSession();

session.startTransaction();

await Promise.all([
  db.command({ insert: 'a', documents: [{ x: 1 }] }, { session }),
  db.command({ insert: 'b', documents: [{ y: 1 }] }, { session })
]);

await session.commitTransaction();
```

The code may appear straightforward, but the session contains mutable transaction-start state. The first command changes `isStartingTransaction`.

### **Safer sequential pattern**

```js
const session = client.startSession();

try {
  session.startTransaction();

  await db.command({ insert: 'a', documents: [{ x: 1 }] }, { session });
  await db.command({ insert: 'b', documents: [{ y: 1 }] }, { session });

  await session.commitTransaction();
} catch (err) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }
  throw err;
} finally {
  session.endSession();
}
```

> Warning
> `Db` does not serialize operations for a session. If you share a session across concurrent work, your application owns the ordering.

# **8. Concurrent Cursors**

`db.aggregate()` returns an `AggregationCursor`.

The cursor is stateful. It owns:

* cursor id
* current batch
* current batch index
* executed flag
* closed flag
* transform function
* options

## **8.1 One cursor, one consumer**

### **Avoid**

```js
const cursor = db.aggregate([{ $currentOp: {} }]);

await Promise.all([
  cursor.toArray(),
  cursor.toArray()
]);
```

Both consumers would share the same mutable cursor state.

### **Prefer separate cursors**

```js
const first = db.aggregate([{ $currentOp: {} }]);
const second = db.aggregate([{ $currentOp: {} }]);

await Promise.all([
  first.toArray(),
  second.toArray()
]);
```

## **8.2 Use `clone()` before consumption**

```js
const base = db.aggregate([{ $currentOp: {} }]).batchSize(50);

const a = base.clone();
const b = base.clone();

await Promise.all([
  a.toArray(),
  b.toArray()
]);
```

`clone()` copies the pipeline and options into a fresh cursor. It does not copy execution state.

## **8.3 Modifier timing under concurrency**

Cursor modifiers mutate the cursor’s `options`.

### **Avoid modifying while consuming**

```js
const cursor = db.aggregate([{ $currentOp: {} }]);

const read = cursor.toArray();

cursor.batchSize(10);
cursor.comment('late-change');

await read;
```

### **Prefer configure-then-consume**

```js
const cursor = db
  .aggregate([{ $currentOp: {} }])
  .batchSize(10)
  .comment('configured-before-use');

const docs = await cursor.toArray();
```

# **9. Concurrent Change Streams**

`db.watch()` returns a stateful `ChangeStream`.

The stream owns:

* `cursor`
* `resumeToken`
* `isClosed`
* event listeners
* parent reference
* pipeline/options

## **9.1 Do not mix consumption modes**

### **Avoid**

```js
const stream = db.watch();

stream.on('change', change => {
  console.log('event mode:', change);
});

for await (const change of stream) {
  console.log('iterator mode:', change);
}
```

Event mode and iterator mode share the same underlying cursor and resume token.

## **9.2 Choose one mode**

### **Event mode**

```js
const stream = db.watch();

stream.on('error', console.error);

stream.on('change', change => {
  console.log(change);
});
```

### **Pull mode**

```js
const stream = db.watch();

try {
  for await (const change of stream) {
    console.log(change);
  }
} finally {
  await stream.close();
}
```

## **9.3 One stream per independent consumer**

If two independent workers need to process changes independently, create two streams.

```js
const auditStream = db.watch();
const metricsStream = db.watch();

try {
  await Promise.all([
    consumeAudit(auditStream),
    consumeMetrics(metricsStream)
  ]);
} finally {
  await auditStream.close();
  await metricsStream.close();
}
```

# **10. Pool Pressure Under Concurrent Work**

Concurrent `Db` operations share the same client pool.

## **10.1 High-pressure sources**

| Source                       | Why it can pressure the pool                                |
| ---------------------------- | ----------------------------------------------------------- |
| many immediate command calls | each needs a pooled connection                              |
| many concurrent cursors      | initial command and `getMore` calls need connections        |
| many change streams          | long-running workflows repeatedly need server communication |
| slow server commands         | hold connections longer                                     |
| application fan-out loops    | create bursts larger than `maxPoolSize`                     |

## **10.2 Visible symptom**

```text
Connection pool wait queue timeout
```

## **10.3 Bounded concurrency helper**

```js
async function mapWithLimit(items, limit, fn) {
  const results = [];
  const executing = new Set();

  for (const item of items) {
    const promise = Promise.resolve().then(() => fn(item));

    results.push(promise);
    executing.add(promise);

    promise.finally(() => executing.delete(promise));

    if (executing.size >= limit) {
      await Promise.race(executing);
    }
  }

  return Promise.all(results);
}
```

### **Example**

```js
const names = await db.getCollectionNames();

const counts = await mapWithLimit(names, 5, async (name) => {
  return db.collection(name).countDocuments({});
});
```

> Note
> Pool tuning happens on `MongoClient`, not `Db`.

# **11. Race-Safe Recipes**

## **11.1 Shared `Db`, fresh commands**

```js
const db = client.db('app');

async function ping() {
  return db.command({ ping: 1 });
}

await Promise.all([ping(), ping(), ping()]);
```

## **11.2 Shared `Db`, fresh collection wrappers**

```js
async function findUser(email) {
  return db.collection('users').findOne({ email });
}

async function findOrder(orderId) {
  return db.collection('orders').findOne({ orderId });
}

await Promise.all([
  findUser('alice@example.com'),
  findOrder('ord_1')
]);
```

## **11.3 Clone index specs per concurrent operation**

```js
const baseSpecs = [
  { key: { email: 1 } },
  { key: { createdAt: -1 } }
];

const cloneSpecs = () => baseSpecs.map(spec => ({
  ...spec,
  key: { ...spec.key }
}));

await Promise.all([
  db.createIndexes('users', cloneSpecs()),
  db.createIndexes('admins', cloneSpecs())
]);
```

## **11.4 One cursor per consumer**

```js
async function loadOps() {
  return db.aggregate([{ $currentOp: {} }]).toArray();
}

await Promise.all([
  loadOps(),
  loadOps()
]);
```

## **11.5 One stream per worker**

```js
async function worker(label) {
  const stream = db.watch();

  try {
    for await (const change of stream) {
      console.log(label, change);
      break;
    }
  } finally {
    await stream.close();
  }
}

await Promise.all([
  worker('audit'),
  worker('metrics')
]);
```

# **12. Concurrency Troubleshooting Matrix**

| Symptom                                                              | Likely cause                                                   | How to confirm                                                                | Fix                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `Connection pool wait queue timeout` under load                      | Too many concurrent operations for the client pool             | Count concurrent commands/cursors/streams                                     | Limit concurrency or increase client `maxPoolSize`          |
| Index spec objects unexpectedly contain `name`                       | Concurrent or repeated `createIndexes()` mutated shared specs  | Log specs before and after each call                                          | Clone specs or provide explicit names                       |
| Two consumers of the same cursor get missing or inconsistent results | Cursor state is shared and consumed sequentially               | Check whether the same cursor object is passed to multiple readers            | Create separate cursors or use `clone()` before consumption |
| Change stream resume token changes unexpectedly                      | Multiple consumers share one stream                            | Inspect where the stream object is passed                                     | Use one stream per consumer                                 |
| Event and iterator watch behavior conflict                           | Mixed consumption modes on one `ChangeStream`                  | Search for both `.on('change')` and `for await` / `next()` on the same stream | Pick one consumption mode per stream                        |
| Transaction behavior is inconsistent                                 | One session is shared across concurrent transactional commands | Inspect session reuse and `Promise.all` usage                                 | Serialize transaction work or use separate sessions         |
| Wrong database used in concurrent code                               | Mutable `db.databaseName` was changed manually                 | Search for assignments to `db.databaseName`                                   | Treat `Db` fields as read-only; create another `Db`         |
| Helper options override generated command fields                     | Shared mutable options object gained conflicting keys          | Log sanitized option keys at call boundaries                                  | Build fresh allowlisted options per call                    |

# **13. Confirmed Implementation Notes**

| Behavior                                                                | Status      | Why it matters                                              |
| ----------------------------------------------------------------------- | ----------- | ----------------------------------------------------------- |
| `Db` does not keep per-operation mutable state                          | ✅ Confirmed | A `Db` wrapper can be shared for normal command routing     |
| `collection()`, `admin()`, and `getSiblingDB()` return fresh wrappers   | ✅ Confirmed | Wrapper creation is local and uncached                      |
| `MongoClient.executeCommand()` acquires a pooled connection per command | ✅ Confirmed | Concurrent `Db` work is pool-bound                          |
| `createIndexes()` mutates spec objects by adding missing `name` fields  | ✅ Confirmed | Shared spec arrays are not race-safe                        |
| Many helper `options` objects are spread into command documents         | ✅ Confirmed | Shared mutable options can reshape commands                 |
| Sessions carry mutable lifecycle and transaction state                  | ✅ Confirmed | `Db` does not serialize session use                         |
| `AggregationCursor` owns mutable execution and batch state              | ✅ Confirmed | Use one cursor per consumer                                 |
| `ChangeStream` owns mutable cursor, resume token, and closed state      | ✅ Confirmed | Use one stream per consumption workflow                     |
| `Db` has no built-in concurrency limit or queue                         | ✅ Confirmed | Application code and client pool sizing control concurrency |

Reply: “Begin Chapter 20” to continue.
