---
title: Main Features
description: session declarations, setup, migration workflow, native escape hatches, invariants, and quality gates for RawMongo.
section: rawmongo-session
docPath: rawmongo/session
category: RawMongo session
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

RawMongo Session is the `ClientSession` layer behind RawMongo’s session-aware operations and transaction helpers. It provides logical session ids, transaction state, commit/abort lifecycle methods, session cleanup, causal-consistency helpers, and integration with RawMongo’s command executor.

This document is the production feature reference for `src/rawmongo/driver/session.js`.

---

### 1. Feature Summary

RawMongo Session provides:

- `ClientSession` construction with BSON UUID-backed `lsid`.
- Native-driver-style `client.startSession()` usage.
- Facade-level `Mongo.startSession()` usage.
- Manual transaction lifecycle control.
- `withTransaction()` helper flow.
- `commitTransaction()` and `abortTransaction()` command dispatch.
- `endSession()` cleanup using `endSessions`.
- Session state fields such as `inTransaction`, `txnNumber`, `isStartingTransaction`, and `hasEnded`.
- Cluster time and operation time advancement helpers.
- Integration with `MongoClient.executeCommand()` session injection.
- Collection-level option propagation for `{ session }`.
- RawNode-friendly helpers through `Mongo.withSession()` and `Mongo.transaction()`.

---

### 2. Definition

A RawMongo session is a logical execution context that can be attached to MongoDB operations.

```js picker
const session = Mongo.startSession();

await Mongo.db('app').users.insertOne(
  { name: 'Alice' },
  { session }
);
```

RawMongo sends the session id to MongoDB through the command execution layer. When a transaction is active, RawMongo also sends transaction fields with each command in that transaction.

---

### 3. Entry Points

#### `Mongo.startSession()`

Use this in framework-style RawNode code.

```js picker
import { Mongo } from '#rawmongo';

const session = Mongo.startSession();
```

#### `client.startSession()`

Use this when migrating from the MongoDB Native Node.js Driver.

```js picker
const client = Mongo.client();
const session = client.startSession();
```

#### `Mongo.withSession()`

Use this for automatic cleanup.

```js picker
await Mongo.withSession(async (session, { db }) => {
  await db.users.insertOne({ name: 'Alice' }, { session });
});
```

#### `Mongo.transaction()` / `Mongo.withTransaction()`

Use this for transaction-wrapped application workflows.

```js picker
await Mongo.transaction(async (session, { db }) => {
  await db.orders.insertOne(order, { session });
  await db.order_events.insertOne(event, { session });
});
```

---

### 4. `ClientSession` Constructor

```js picker
constructor(client, options = {})
```

A `ClientSession` stores:

```js picker
this.client = client;
this.options = options;
this.id = { id: new BSON.UUID() };
this.inTransaction = false;
this.txnNumber = 0;
this.isStartingTransaction = false;
this.hasEnded = false;
this.clusterTime = null;
this.operationTime = null;
```

The `id` shape is important:

```js picker
{ id: UUID }
```

MongoDB expects the logical session id to be wrapped in an object with an `id` field. RawMongo follows that shape directly.

---

### 5. Session State Fields

| Field | Purpose |
|---|---|
| `client` | The owning `MongoClient`. |
| `options` | Session options passed at creation time. |
| `id` | Logical session id, shaped as `{ id: UUID }`. |
| `inTransaction` | Whether a transaction is currently active. |
| `txnNumber` | Transaction number sent to MongoDB during active transactions. |
| `isStartingTransaction` | Marks the first operation in a transaction so RawMongo can send `startTransaction: true`. |
| `hasEnded` | Prevents reuse after session shutdown. |
| `clusterTime` | Stores advanced cluster time for causal consistency workflows. |
| `operationTime` | Stores advanced operation time. |
| `txnOptions` | Stores options passed to `startTransaction(options)`. |

---

### 6. Manual Session Usage

Manual sessions give full control over lifecycle.

```js picker
const db = Mongo.db('app');
const session = Mongo.startSession();

try {
  await db.users.insertOne(
    { name: 'Alice', created_at: new Date() },
    { session }
  );

  await db.audit_logs.insertOne(
    { action: 'user_created', created_at: new Date() },
    { session }
  );
} finally {
  await session.endSession();
}
```

Use this when:

- You need a session without a transaction.
- You want manual transaction control.
- You are writing low-level scripts or migration utilities.
- You are matching native-driver-style code.

---

### 7. `Mongo.withSession()`

`Mongo.withSession()` creates a session, passes useful context to the callback, then calls `endSession()` in a `finally` block.

```js picker
await Mongo.withSession(async (session, ctx) => {
  const { client, db, rawDb, collection, Mongo } = ctx;

  await db.users.insertOne(
    { name: 'Alice' },
    { session }
  );

  await collection('audit_logs').insertOne(
    { action: 'created_user' },
    { session }
  );
});
```

Context object:

| Property | Description |
|---|---|
| `client` | Active `MongoClient`. |
| `db` | Shell-style proxied database. |
| `rawDb` | Native-style unproxied database. |
| `collection(name)` | Collection resolver bound to the selected database/client. |
| `Mongo` | RawMongo facade. |

---

### 8. Transaction Lifecycle

#### `startTransaction(options = {})`

Starts a transaction on the session.

```js picker
session.startTransaction({
  readConcern: { level: 'snapshot' },
  writeConcern: { w: 'majority' },
});
```

Current behavior:

- Throws if a transaction is already active.
- Throws if the session has ended.
- Sets `inTransaction = true`.
- Sets `isStartingTransaction = true`.
- Increments `txnNumber`.
- Stores `txnOptions`.

#### `commitTransaction()`

Commits the active transaction.

```js picker
await session.commitTransaction();
```

Current behavior:

- Throws if no transaction is active.
- Sends `{ commitTransaction: 1 }` against the `admin` database.
- Passes `{ session: this }` so the command executor injects `lsid` and transaction metadata.
- Clears transaction state in `finally`.

#### `abortTransaction()`

Aborts the active transaction.

```js picker
await session.abortTransaction();
```

Current behavior:

- Throws if no transaction is active.
- Sends `{ abortTransaction: 1 }` against the `admin` database.
- Ignores abort errors as best effort.
- Clears transaction state in `finally`.

#### `withTransaction(fn, options = {})`

Runs a callback in a transaction.

```js picker
await session.withTransaction(async (session) => {
  await db.orders.insertOne(order, { session });
  await db.order_events.insertOne(event, { session });
});
```

Current behavior:

- Calls `startTransaction(options)`.
- Runs the callback.
- Commits on success.
- Aborts if the callback throws and the transaction is still active.
- Rethrows the original error.

---

### 9. Facade Transaction Helper

`Mongo.transaction()` wraps `Mongo.withSession()` and delegates to `session.withTransaction()`.

```js picker
await Mongo.transaction(async (session, { db }) => {
  await db.accounts.updateOne(
    { _id: fromAccountId },
    { $inc: { balance: -100 } },
    { session }
  );

  await db.accounts.updateOne(
    { _id: toAccountId },
    { $inc: { balance: 100 } },
    { session }
  );
});
```

`Mongo.withTransaction()` is an alias for `Mongo.transaction()`.

```js picker
await Mongo.withTransaction(async (session, { db }) => {
  await db.users.insertOne({ name: 'Alice' }, { session });
});
```

---

### 10. Command Execution Integration

RawMongo’s command executor handles the session object. Application code passes only `{ session }`.

```js picker
await db.users.updateOne(
  { email: 'alice@example.com' },
  { $set: { verified: true } },
  { session }
);
```

Internally, RawMongo adds:

```js picker
finalCommand.lsid = session.id;
```

If `session.inTransaction` is true, RawMongo also adds:

```js picker
finalCommand.txnNumber = new BSON.Long(session.txnNumber);
finalCommand.autocommit = false;
```

For the first operation in a transaction, it adds:

```js picker
finalCommand.startTransaction = true;
session.isStartingTransaction = false;
```

RawMongo also prevents use of ended sessions:

```txt picker
Cannot use a session that has ended.
```

---

### 11. Collection Option Propagation

RawMongo Collection treats `session` as a driver execution option, not a MongoDB command field.

```js picker
await db.users.insertMany(
  [{ name: 'Alice' }, { name: 'Bob' }],
  {
    session,
    ordered: false,
    writeConcern: { w: 'majority' },
    comment: 'seed users',
  }
);
```

This matters because `session` belongs to command execution. It should not be embedded into command documents like this:

```js picker
// Do not do this manually.
{
  insert: 'users',
  session: session
}
```

RawMongo handles the correct separation for collection operations.

---

### 12. Read Operations with Sessions

Sessions can be passed to reads.

```js picker
const user = await db.users.findOne(
  { email: 'alice@example.com' },
  {
    session,
    readConcern: { level: 'majority' },
    readPreference: 'primary',
    comment: 'read user inside workflow',
  }
);
```

For cursor reads:

```js picker
for await (const user of db.users.find({ active: true }, { session }).batchSize(500)) {
  console.log(user.email);
}
```

---

### 13. Write Operations with Sessions

```js picker
await db.orders.insertOne(order, {
  session,
  writeConcern: { w: 'majority' },
  comment: 'create order',
});
```

```js picker
await db.inventory.updateOne(
  { sku, available: { $gte: quantity } },
  { $inc: { available: -quantity } },
  {
    session,
    writeConcern: { w: 'majority' },
    comment: 'reserve inventory',
  }
);
```

```js picker
await db.pending_jobs.deleteMany(
  { status: 'completed' },
  {
    session,
    writeConcern: { w: 1 },
    comment: 'cleanup completed jobs',
  }
);
```

---

### 14. Production Transaction Recipe

Use this structure for enterprise workflows:

```js picker
export async function transferFunds({ fromAccountId, toAccountId, amount }) {
  validateTransferInput({ fromAccountId, toAccountId, amount });

  return Mongo.transaction(async (session, { db }) => {
    const debit = await db.accounts.updateOne(
      { _id: fromAccountId, balance: { $gte: amount } },
      { $inc: { balance: -amount } },
      {
        session,
        writeConcern: { w: 'majority' },
        comment: 'funds:debit',
      }
    );

    if (debit.modifiedCount !== 1) {
      throw new Error('Insufficient funds or missing source account.');
    }

    const credit = await db.accounts.updateOne(
      { _id: toAccountId },
      { $inc: { balance: amount } },
      {
        session,
        writeConcern: { w: 'majority' },
        comment: 'funds:credit',
      }
    );

    if (credit.modifiedCount !== 1) {
      throw new Error('Missing destination account.');
    }

    await db.ledger.insertOne(
      {
        type: 'transfer',
        from_account_id: fromAccountId,
        to_account_id: toAccountId,
        amount,
        created_at: new Date(),
      },
      {
        session,
        writeConcern: { w: 'majority' },
        comment: 'funds:ledger',
      }
    );
  });
}
```

Why this pattern is strong:

- Validation happens before the transaction.
- Transaction work is short and database-only.
- Each operation carries the same session.
- Write concern is explicit.
- Comments make database profiling and logs easier to trace.
- Domain errors abort automatically.

---

### 15. Retry Wrapper Pattern

The current `ClientSession.withTransaction()` does not document an automatic retry loop for transient transaction errors. For critical production workflows, wrap the transaction in a bounded retry policy.

```js picker
export async function retryTransaction(work, {
  attempts = 3,
  baseDelayMs = 25,
} = {}) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await Mongo.transaction(work);
    } catch (error) {
      lastError = error;

      if (!isRetryableTransactionError(error) || attempt === attempts) {
        throw error;
      }

      await delay(baseDelayMs * attempt);
    }
  }

  throw lastError;
}

function isRetryableTransactionError(error) {
  const labels = error?.errorLabels || error?.result?.errorLabels || [];
  return labels.includes('TransientTransactionError') ||
         labels.includes('UnknownTransactionCommitResult');
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
```

Use this only for idempotent transaction functions.

---

### 16. Ending Sessions

Manual sessions should always be ended.

```js picker
const session = Mongo.startSession();

try {
  await doWork(session);
} finally {
  await session.endSession();
}
```

`endSession()` current behavior:

- Returns immediately if the session has already ended.
- Sets `hasEnded = true`.
- Sends an `endSessions` command to the `admin` database.
- Passes `{ session: null }` to avoid recursive session injection.
- Uses fire-and-forget cleanup and ignores cleanup failure.

This means manual session code should not reuse a session after `endSession()`.

---

### 17. Causal State Helpers

RawMongo Session includes helpers for tracking causal state:

```js picker
session.advanceClusterTime(clusterTime);
session.advanceOperationTime(operationTime);
```

#### `advanceClusterTime(clusterTime)`

Updates `session.clusterTime` if the supplied cluster time is newer.

```js picker
session.advanceClusterTime(response.$clusterTime);
```

#### `advanceOperationTime(operationTime)`

Updates `session.operationTime` if the supplied operation time is newer.

```js picker
session.advanceOperationTime(result.operationTime);
```

These are low-level helpers intended for future or advanced causal consistency flows.

---

### 18. Multi-Collection Transaction Example

```js picker
await Mongo.transaction(async (session, { db }) => {
  const created = await db.users.insertOne(
    {
      email: 'alice@example.com',
      name: 'Alice',
      created_at: new Date(),
    },
    { session }
  );

  await db.profiles.insertOne(
    {
      user_id: created.insertedId,
      display_name: 'Alice',
      created_at: new Date(),
    },
    { session }
  );

  await db.audit_logs.insertOne(
    {
      type: 'user.created',
      user_id: created.insertedId,
      created_at: new Date(),
    },
    { session }
  );
});
```

---

### 19. RawNode Controller Example

```js picker
import { Mongo } from '#rawmongo';

export class CheckoutController {
  async store(req, res) {
    const { userId, sku, quantity } = req.body;

    await Mongo.transaction(async (session, { db }) => {
      const order = await db.orders.insertOne(
        {
          user_id: userId,
          sku,
          quantity,
          status: 'pending',
          created_at: new Date(),
        },
        { session, writeConcern: { w: 'majority' } }
      );

      await db.inventory.updateOne(
        { sku, available: { $gte: quantity } },
        { $inc: { available: -quantity } },
        { session, writeConcern: { w: 'majority' } }
      );

      await db.order_events.insertOne(
        {
          order_id: order.insertedId,
          type: 'checkout.started',
          created_at: new Date(),
        },
        { session }
      );
    });

    return res.json({ ok: true });
  }
}
```

---

### 20. Native Driver Migration

Before:

```js picker
import { MongoClient } from 'mongodb';

const client = new MongoClient(uri);
await client.connect();

const session = client.startSession();
try {
  await client.db('app').collection('users').insertOne(
    { name: 'Alice' },
    { session }
  );
} finally {
  await session.endSession();
}
```

After:

```js picker
import { MongoClient } from '#rawmongo';

const client = new MongoClient(uri);
await client.connect();

const session = client.startSession();
try {
  await client.db('app').collection('users').insertOne(
    { name: 'Alice' },
    { session }
  );
} finally {
  await session.endSession();
}
```

Optional facade style:

```js picker
import { Mongo } from '#rawmongo';

await Mongo.connect(uri, { dbName: 'app' });

await Mongo.withSession(async (session, { db }) => {
  await db.users.insertOne({ name: 'Alice' }, { session });
});
```

---

### 21. Security Guidance

Sessions are not authentication sessions. They are database logical sessions.

Do not confuse:

```txt picker
RawMongo ClientSession  -> MongoDB logical session / transaction context
RawNode HTTP Session    -> browser/app session storage
RawNode Auth            -> user authentication and authorization
```

Security recommendations:

- Never expose session ids to clients.
- Do not store `ClientSession` objects in HTTP sessions.
- Do not share a session object across concurrent requests.
- Keep transactions short.
- Validate authorization before starting transaction work.
- Use `writeConcern` intentionally for critical writes.
- Use `comment` for audit-friendly profiling and diagnostics.

---

### 22. Performance Guidance

#### Keep transactions short

Transactions hold database resources. Avoid long-running work inside a transaction.

```txt picker
Good:
  validate → start transaction → write → commit

Avoid:
  start transaction → upload file → call external API → wait for user input → write → commit
```

#### Use one session per workflow

```js picker
await Mongo.withSession(async (session, { db }) => {
  await db.a.insertOne(docA, { session });
  await db.b.insertOne(docB, { session });
});
```

#### Do not reuse ended sessions

```js picker
await session.endSession();

// Do not pass this session into future commands.
```

#### Prefer comments for observability

```js picker
await db.orders.updateOne(filter, update, {
  session,
  comment: 'checkout:update-order-status',
});
```

---

### 23. Testing Strategy

#### Unit test transaction success

```js picker
await Mongo.transaction(async (session, { db }) => {
  await db.test.insertOne({ ok: true }, { session });
});
```

Assert:

- Operation succeeds.
- Session is ended by facade helper.
- Data is committed.

#### Unit test transaction abort

```js picker
try {
  await Mongo.transaction(async (session, { db }) => {
    await db.test.insertOne({ should_abort: true }, { session });
    throw new Error('force abort');
  });
} catch {}
```

Assert:

- Error is rethrown.
- Transaction abort path is triggered.
- No partial transaction result is visible when running on a transaction-capable topology.

#### Test manual cleanup

```js picker
const session = Mongo.startSession();
await session.endSession();

try {
  await db.users.findOne({}, { session });
} catch (error) {
  console.log(error.message); // Cannot use a session that has ended.
}
```

---

### 24. Observability

Use `comment` on session-aware operations:

```js picker
await db.users.updateOne(
  { _id: userId },
  { $set: { email_verified: true } },
  {
    session,
    comment: 'user:verify-email',
  }
);
```

Use admin/server diagnostics outside the transaction:

```js picker
await Mongo.ping();
await Mongo.serverStatus();
```

Use collection and database diagnostics when needed:

```js picker
await Mongo.db('app').stats();
await Mongo.db('app').users.stats();
```

---

### 25. Common Mistakes

#### Forgetting `{ session }`

Starting a transaction is not enough. Every operation that belongs to the transaction must receive the same session.

```js picker
// Wrong: this write is outside the session.
await db.users.insertOne({ name: 'Alice' });

// Right.
await db.users.insertOne({ name: 'Alice' }, { session });
```

#### Reusing an ended session

```js picker
await session.endSession();
await db.users.findOne({}, { session }); // error
```

#### Starting a nested transaction on the same session

```js picker
session.startTransaction();
session.startTransaction(); // throws
```

#### Doing external network work inside a transaction

```js picker
await Mongo.transaction(async (session, { db }) => {
  await db.orders.insertOne(order, { session });

  // Avoid this inside the transaction.
  await fetch('https://external-service.example/charge');
});
```

Move external calls before or after the transaction, depending on your domain design.

---

### 26. Current Boundaries

RawMongo Session is intentionally small and focused. Current implementation notes:

- `withTransaction()` commits on success and aborts on error, but does not currently document an automatic transient-error retry loop.
- `startTransaction(options)` stores transaction options on `session.txnOptions`; for deterministic command-level behavior today, pass read/write concerns and comments directly to operations.
- `endSession()` is fire-and-forget and ignores cleanup failures.
- Transactions require a MongoDB topology that supports transactions, such as a replica set or sharded cluster.
- Session objects should be scoped to one logical workflow and should not be shared globally.

---

### 27. API Reference

#### `new ClientSession(client, options = {})`

Creates a session object.

#### `session.startTransaction(options = {})`

Starts a transaction and prepares transaction metadata for subsequent commands.

#### `session.commitTransaction()`

Commits the active transaction.

#### `session.abortTransaction()`

Aborts the active transaction.

#### `session.withTransaction(fn, options = {})`

Runs `fn(session)` inside a transaction, commits on success, aborts on error, and rethrows failures.

#### `session.endSession()`

Marks the session as ended and sends an `endSessions` command.

#### `session.advanceClusterTime(clusterTime)`

Updates the stored cluster time when the provided value is newer.

#### `session.advanceOperationTime(operationTime)`

Updates the stored operation time when the provided value is newer.

#### `Mongo.startSession(options = {})`

Creates a session from the active RawMongo client.

#### `Mongo.withSession(callback, options = {})`

Creates a session, passes it into a callback, and ends it automatically.

#### `Mongo.transaction(callback, options = {})`

Runs a callback inside `session.withTransaction()` using RawMongo facade context.

#### `Mongo.withTransaction(callback, options = {})`

Alias for `Mongo.transaction()`.

---

### 28. Production Checklist

Before using sessions and transactions in production:

- Confirm your MongoDB deployment supports transactions.
- Pass `{ session }` into every operation that belongs to the workflow.
- Keep transaction callbacks short and database-only.
- End manual sessions in `finally`.
- Use `Mongo.withSession()` for automatic cleanup.
- Use `Mongo.transaction()` for common transaction flows.
- Pass `writeConcern` for critical writes.
- Pass `readConcern` where required by the workflow.
- Use `comment` for traceability.
- Avoid sharing sessions across concurrent requests.
- Add retry wrappers for critical idempotent transaction workflows if needed.
- Test commit and abort paths.
- Monitor slow operations and transaction duration.

---

### 29. The Bottom Line

RawMongo Session gives RawNode applications the core session and transaction primitives needed for serious MongoDB workflows.

It is explicit, predictable, native-driver-inspired, and integrated directly into RawMongo’s facade, client, collection, and command execution stack.

```txt picker
Use ClientSession when one logical workflow needs one database execution context.
Use transactions when several writes must commit or fail as one unit.
Use Mongo.withSession() and Mongo.transaction() when you want framework-level safety and cleanup.
```
