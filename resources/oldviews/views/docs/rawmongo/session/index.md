---
title: RawMongo session
description: session declarations, setup, migration workflow, native escape hatches, invariants, and quality gates for RawMongo.
section: rawmongo-session
docPath: rawmongo/session
category: RawMongo session
sourceFile: src/rawmongo/session/index.js
tags: [rawmongo, session, declaration]
---

RawMongo Session is the session and transaction layer for RawMongo. It gives every database operation a logical MongoDB session identity, lets related reads and writes share the same execution context, and powers multi-document transactions through a small, native-driver-inspired `ClientSession` API.

RawMongo Session is built for production workloads that need safer writes, transactional workflows, audit-friendly operation grouping, and native MongoDB session semantics without adding external dependencies.

```js picker
import { Mongo } from '#rawmongo';

const db = Mongo.db('banking');
const session = Mongo.startSession();

try {
  await db.accounts.updateOne(
    { _id: fromAccountId },
    { $inc: { balance: -100 } },
    { session, writeConcern: { w: 'majority' } }
  );

  await db.accounts.updateOne(
    { _id: toAccountId },
    { $inc: { balance: 100 } },
    { session, writeConcern: { w: 'majority' } }
  );
} finally {
  await session.endSession();
}
```

---

### What RawMongo Session Is

RawMongo Session is the `ClientSession` implementation used by RawMongo’s driver, collection APIs, query APIs, and transaction helpers.

A session represents a logical operation context. When a session is passed to an operation, RawMongo sends the session id (`lsid`) with the MongoDB command. When a transaction is active, RawMongo also sends transaction metadata such as `txnNumber`, `autocommit: false`, and `startTransaction: true` for the first transactional command.

In plain terms:

```txt picker
ClientSession = logical MongoDB session + transaction state + lifecycle control
```

Use RawMongo Session when you need:

- Several operations to belong to the same MongoDB session.
- Multi-document transaction flows.
- Safer write workflows across multiple collections.
- Native-driver-style migration from `client.startSession()`.
- Framework-level helpers such as `Mongo.withSession()` and `Mongo.transaction()`.

---

### Why It Matters

MongoDB is document-first, but real applications often need workflows that span more than one document or collection.

Examples:

- Move money between accounts.
- Create a user and an audit log together.
- Write an order, ledger entry, inventory update, and notification record as one unit.
- Run operational scripts where every command should share a single logical session.
- Build reliable domain workflows without scattering session plumbing through every service.

RawMongo Session gives those workflows a clean, explicit, production-ready surface.

---

### Fastest Way to Use It

#### Manual session

```js picker
const db = Mongo.db('app');
const session = Mongo.startSession();

try {
  await db.users.insertOne(
    { name: 'Alice', created_at: new Date() },
    { session }
  );

  await db.audit_logs.insertOne(
    {
      action: 'user_created',
      actor: 'system',
      created_at: new Date(),
    },
    { session }
  );
} finally {
  await session.endSession();
}
```

#### Auto-cleanup session

```js picker
await Mongo.withSession(async (session, { db, collection }) => {
  await db.users.insertOne(
    { name: 'Alice', created_at: new Date() },
    { session }
  );

  await collection('audit_logs').insertOne(
    { action: 'user_created', created_at: new Date() },
    { session }
  );
});
```

#### Transaction helper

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

  await db.ledger.insertOne(
    {
      from_account_id: fromAccountId,
      to_account_id: toAccountId,
      amount: 100,
      created_at: new Date(),
    },
    { session }
  );
});
```

---

### Strongest Selling Points

#### Native-driver-inspired

Developers migrating from the MongoDB Native Node.js Driver can keep the familiar mental model:

```js picker
const client = Mongo.client();
const session = client.startSession();

try {
  await client.db('app').collection('users').insertOne(
    { name: 'Native Style' },
    { session }
  );
} finally {
  await session.endSession();
}
```

#### mongosh-friendly

RawMongo’s shell-style facade works naturally with sessions:

```js picker
const db = Mongo.db('app');
const session = Mongo.startSession();

try {
  await db.users.updateOne(
    { email: 'alice@example.com' },
    { $set: { verified: true } },
    { session, comment: 'verify user' }
  );
} finally {
  await session.endSession();
}
```

#### Transaction-ready

The `ClientSession` manages transaction state internally:

```txt picker
startTransaction()
  -> marks session as inTransaction
  -> increments txnNumber
  -> marks first command with startTransaction

commitTransaction()
  -> sends commitTransaction command
  -> clears transaction state

abortTransaction()
  -> sends abortTransaction command
  -> clears transaction state
```

#### Production option propagation

RawMongo Collection separates driver execution options from MongoDB command fields. `session` is passed to `MongoClient.executeCommand()` as an execution option instead of being leaked into the command document.

```js picker
await db.orders.insertMany(
  [{ number: 'A1001' }, { number: 'A1002' }],
  {
    session,
    ordered: false,
    writeConcern: { w: 'majority' },
    comment: 'checkout order batch',
  }
);
```

#### Explicit lifecycle

Sessions are explicit. You can end them manually or use helpers that end them automatically.

```js picker
await Mongo.withSession(async (session) => {
  // work
}); // session.endSession() runs in finally
```

#### Zero dependency

RawMongo Session uses RawMongo’s own driver stack, BSON primitives, and Node.js-native async flows. It does not require external session libraries.

---

### Core API at a Glance

```js picker
const session = Mongo.startSession(options);

session.startTransaction(options);
await session.commitTransaction();
await session.abortTransaction();
await session.withTransaction(async (session) => {});
await session.endSession();

session.advanceClusterTime(clusterTime);
session.advanceOperationTime(operationTime);
```

Facade helpers:

```js picker
Mongo.startSession(options);
Mongo.withSession(callback, options);
Mongo.transaction(callback, options);
Mongo.withTransaction(callback, options);
```

Native-driver-style helpers:

```js picker
const client = Mongo.client();
const session = client.startSession(options);
```

---

### Session Lifecycle

```txt picker
create session
  ↓
pass { session } into operations
  ↓
optional: start transaction
  ↓
commit or abort transaction
  ↓
end session
```

Example:

```js picker
const session = Mongo.startSession();

try {
  session.startTransaction();

  await db.orders.insertOne(order, { session });
  await db.ledger.insertOne(entry, { session });

  await session.commitTransaction();
} catch (error) {
  if (session.inTransaction) {
    await session.abortTransaction();
  }
  throw error;
} finally {
  await session.endSession();
}
```

---

### Transaction Example: Checkout Workflow

```js picker
await Mongo.transaction(async (session, { db }) => {
  const order = {
    user_id: userId,
    status: 'pending',
    total: 199.99,
    created_at: new Date(),
  };

  const created = await db.orders.insertOne(order, {
    session,
    writeConcern: { w: 'majority' },
    comment: 'checkout:create-order',
  });

  await db.inventory.updateOne(
    { sku: 'RN-HOODIE', available: { $gte: 1 } },
    { $inc: { available: -1 } },
    {
      session,
      writeConcern: { w: 'majority' },
      comment: 'checkout:reserve-inventory',
    }
  );

  await db.order_events.insertOne(
    {
      order_id: created.insertedId,
      type: 'order.created',
      created_at: new Date(),
    },
    { session }
  );
});
```

---

### How RawMongo Sends Session Commands

When you pass `{ session }`, RawMongo’s command executor enriches the outgoing MongoDB command.

Session command shape:

```txt picker
{
  ...command,
  $db: dbName,
  lsid: session.id
}
```

Transaction command shape:

```txt picker
{
  ...command,
  $db: dbName,
  lsid: session.id,
  txnNumber: Long(session.txnNumber),
  autocommit: false,
  startTransaction: true // first transaction command only
}
```

This is why application code only needs to pass the session object:

```js picker
await db.users.updateOne(filter, update, { session });
```

---

### Best Production Use Cases

#### Financial transfers

```js picker
await Mongo.transaction(async (session, { db }) => {
  await db.accounts.updateOne({ _id: from }, { $inc: { balance: -amount } }, { session });
  await db.accounts.updateOne({ _id: to }, { $inc: { balance: amount } }, { session });
  await db.ledger.insertOne({ from, to, amount, created_at: new Date() }, { session });
});
```

#### User registration plus audit log

```js picker
await Mongo.transaction(async (session, { db }) => {
  const user = await db.users.insertOne(
    { email, name, created_at: new Date() },
    { session }
  );

  await db.audit_logs.insertOne(
    {
      type: 'user.registered',
      user_id: user.insertedId,
      created_at: new Date(),
    },
    { session }
  );
});
```

#### Saga-style application workflow

```js picker
await Mongo.withSession(async (session, { db }) => {
  await db.import_jobs.insertOne(
    { status: 'started', created_at: new Date() },
    { session, comment: 'import:start' }
  );

  await db.import_events.insertOne(
    { type: 'import.started', created_at: new Date() },
    { session, comment: 'import:event' }
  );
});
```

---

### Manual vs Helper-Based Usage

| Pattern | Best For |
|---|---|
| `Mongo.startSession()` | Full manual lifecycle control. |
| `client.startSession()` | Native-driver-style migration. |
| `Mongo.withSession()` | Auto cleanup without transaction. |
| `session.withTransaction()` | Direct session-controlled transaction. |
| `Mongo.transaction()` | Framework-level transaction helper. |

---

### Production Guidance

Use sessions intentionally:

```js picker
await db.users.updateOne(filter, update, {
  session,
  writeConcern: { w: 'majority' },
  comment: 'admin:user-update',
});
```

Always end manual sessions:

```js picker
const session = Mongo.startSession();

try {
  // work
} finally {
  await session.endSession();
}
```

Keep transactions short:

```txt picker
Good: read small set → write small set → commit
Avoid: long loops, network calls, user prompts, file uploads inside transaction
```

Use stable operation ordering:

```txt picker
Validate input before transaction.
Open transaction.
Perform database writes.
Commit.
Dispatch external notifications after commit.
```

---

### Current Implementation Notes

RawMongo Session currently provides the core session and transaction lifecycle primitives:

- Session id generation with BSON UUID.
- Transaction state tracking.
- `txnNumber` incrementing.
- First-command `startTransaction` marking.
- Commit and abort commands.
- `withTransaction()` convenience flow.
- Fire-and-forget `endSessions` cleanup.
- Cluster time and operation time advancement helpers.

The current implementation does not currently document an automatic retry loop for transient transaction errors. For enterprise-grade workloads, wrap critical transaction workflows in your own retry policy where needed and keep transaction functions idempotent.

Transaction options are stored on the session when `startTransaction(options)` is called. For deterministic command-level behavior today, pass operation-level options such as `readConcern`, `writeConcern`, `comment`, `maxTimeMS`, and `session` directly to the operations that need them.

---

### The Bottom Line

RawMongo Session gives RawNode applications a clean, native-driver-inspired way to group MongoDB operations, run transactions, and build reliable multi-document workflows.

It is small, explicit, fast, framework-ready, and powerful enough for enterprise production flows.

```txt picker
RawMongo Session = native session control + transaction lifecycle + RawNode developer joy
```
