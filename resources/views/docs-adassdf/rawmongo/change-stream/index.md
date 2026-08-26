---
title:  ChangeStream
description: Real-time MongoDB change events for RawNode applications, with collection, database, and cluster-level watch APIs.
section: rawmongo-change-stream
docPath: rawmongo/change-stream
category: Change Stream
sourceFile: src/rawmongo/driver/change-stream.js
tags: [rawmongo, change-stream, realtime]
canonical: /docs/1.x/rawmongo/change-stream
---


**RawMongo ChangeStream** is the real-time database event layer inside RawMongo.

It lets RawNode applications watch MongoDB writes as they happen, then react immediately with cache invalidation, WebSocket broadcasts, audit pipelines, background workflows, search indexing, analytics, or any other real-time application behavior.

```js picker
import { Mongo } from '#rawmongo';

const db = Mongo.db('app');

const stream = db.users.watch(
  [
    {
      $match: {
        operationType: { $in: ['insert', 'update', 'delete'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
  }
);

stream.on('change', async (change) => {
  console.log('User collection changed:', change);
});

stream.on('error', (error) => {
  console.error('Change stream error:', error);
});
```

RawMongo ChangeStream is designed for teams that want **native MongoDB change-stream power** with **RawNode-style simplicity**.

It supports:

- **Collection-level watch** — react to changes in one collection.
- **Database-level watch** — react to changes across a database.
- **Cluster-level watch** — react to changes across the whole deployment when authorized.
- **EventEmitter consumption** — `stream.on('change', handler)`.
- **Async iterator consumption** — `for await (const change of stream)`.
- **Resume tokens** — continue processing from the last observed change.
- **Aggregation pipeline filtering** — reduce noise at the database level before application code runs.
- **RawNode integration** — connect database events to cache, WebSocket, Redis, queues, logs, and application events.

---

### Definition

RawMongo ChangeStream is an **EventEmitter-powered and async-iterator-compatible wrapper around MongoDB `$changeStream` aggregation**.

It is not polling. It is not a timer. It is not an application event bus.

It is a database-backed real-time stream of MongoDB change events.

```txt
MongoDB writes
    ↓
$changeStream aggregation
    ↓
RawMongo AggregationCursor
    ↓
RawMongo ChangeStream
    ↓
EventEmitter or async iterator
    ↓
RawNode application behavior
```

---

### The 30-second version

#### Watch one collection

```js picker
const db = Mongo.db('app');

const stream = db.users.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', (change) => {
  console.log(change.operationType, change.documentKey);
});
```

#### Watch an entire database

```js picker
const stream = Mongo.db('app').watch(
  [
    {
      $match: {
        'ns.coll': { $in: ['users', 'orders', 'sessions'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
  }
);

for await (const change of stream) {
  console.log('Database change:', change.ns, change.operationType);
}
```

#### Watch the entire cluster

```js picker
const stream = Mongo.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', (change) => {
  console.log('Cluster change:', change.ns);
});
```

Cluster-level watch requires a deployment and user privileges that allow cluster-wide change streams.

---

### Why it matters

Modern applications are increasingly real-time by default.

A write in MongoDB often needs to trigger more than one thing:

```txt
user updated
    ├─ invalidate profile cache
    ├─ notify connected dashboard clients
    ├─ update search index
    ├─ write audit metadata
    ├─ refresh read model
    └─ publish domain event
```

Without change streams, teams often reach for polling, cron jobs, custom triggers, or duplicated application logic.

RawMongo ChangeStream lets the database become the source of truth for those reactions.

---

### Strongest selling points

#### 1. Real-time database awareness

RawMongo can listen to MongoDB changes and respond as soon as the server returns change events.

```js picker
Mongo.db('app').orders.watch(
  [{ $match: { operationType: 'insert' } }],
  { fullDocument: 'updateLookup' }
).on('change', async (change) => {
  await notifyOrderDashboard(change.fullDocument);
});
```

#### 2. Natural RawNode usage

Use the same `Mongo.db('app').users` shell-style API already used for CRUD.

```js picker
const db = Mongo.db('app');

await db.users.insertOne({ name: 'Alice' });

db.users.watch().on('change', console.log);
```

#### 3. Native-driver mental model

Change streams are exposed where MongoDB developers expect them:

```txt
collection.watch(...)
db.watch(...)
client.watch(...)
```

RawMongo keeps this shape while also giving you the `Mongo` facade:

```js picker
Mongo.watch([], { fullDocument: 'updateLookup' });
```

#### 4. Two consumption styles

Use event listeners for always-on services:

```js picker
stream.on('change', handleChange);
stream.on('error', handleError);
stream.on('close', handleClose);
```

Use async iteration when you want structured flow control:

```js picker
for await (const change of stream) {
  await processChange(change);
}
```

#### 5. Pipeline-first filtering

Filter in the change stream pipeline before expensive application logic runs.

```js picker
const stream = db.users.watch([
  {
    $match: {
      operationType: { $in: ['insert', 'update'] },
      'fullDocument.active': true,
    },
  },
]);
```

#### 6. Resume-token ready

RawMongo stores the latest change `_id` as `stream.resumeToken` after a change is read.

```js picker
let resumeAfter = null;

const stream = db.users.watch([], { resumeAfter });

stream.on('change', async (change) => {
  resumeAfter = stream.resumeToken;
  await saveResumeToken('users-stream', resumeAfter);
});
```

#### 7. Production-friendly lifecycle

Streams can be closed cleanly during shutdown.

```js picker
process.on('SIGTERM', async () => {
  await stream.close();
  await Mongo.close();
});
```

---

### Entry points

| Entry point | Scope | Best for |
|---|---:|---|
| `Mongo.db('app').users.watch()` | Collection | One collection, low noise, precise listeners |
| `Mongo.collection('users').watch()` | Collection | Native-style collection access |
| `Mongo.rawDb('app').collection('users').watch()` | Collection | Native-driver-style migration code |
| `Mongo.db('app').watch()` | Database | Multiple collections in one database |
| `Mongo.client().watch()` | Cluster | Deployment-wide changes |
| `Mongo.watch()` | Cluster | Facade shortcut for cluster-level watch |

---

### Collection-level watch

Collection-level watch is the most common and most efficient starting point.

```js picker
const db = Mongo.db('app');

const users = db.users.watch(
  [
    {
      $match: {
        operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
    comment: 'users realtime listener',
  }
);

users.on('change', async (change) => {
  switch (change.operationType) {
    case 'insert':
      await onUserCreated(change.fullDocument);
      break;

    case 'update':
    case 'replace':
      await onUserUpdated(change.documentKey, change.fullDocument);
      break;

    case 'delete':
      await onUserDeleted(change.documentKey);
      break;
  }
});
```

Use collection-level watch when the listener belongs to one collection and you want the least possible stream noise.

---

### Database-level watch

Database-level watch is useful when a service owns an entire database and needs to respond to multiple collections.

```js picker
const stream = Mongo.db('commerce').watch(
  [
    {
      $match: {
        'ns.coll': { $in: ['orders', 'payments', 'refunds'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
  }
);

for await (const change of stream) {
  if (change.ns.coll === 'orders') {
    await handleOrderChange(change);
  }

  if (change.ns.coll === 'payments') {
    await handlePaymentChange(change);
  }

  if (change.ns.coll === 'refunds') {
    await handleRefundChange(change);
  }
}
```

Use database-level watch when a service needs one stream for multiple collections.

---

### Cluster-level watch

Cluster-level watch listens across the deployment and is usually reserved for infrastructure, audit, replication, platform, or observability use cases.

```js picker
const stream = Mongo.watch(
  [
    {
      $match: {
        'ns.db': { $in: ['app', 'commerce', 'analytics'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
  }
);

stream.on('change', async (change) => {
  await auditClusterChange(change);
});
```

Use cluster-level watch carefully. It can produce a large number of events and usually requires broader privileges.

---

### EventEmitter mode

EventEmitter mode is ideal for long-running services.

```js picker
const stream = Mongo.db('app').users.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', async (change) => {
  await processChange(change);
});

stream.on('error', (error) => {
  console.error('[users stream] error:', error);
});

stream.on('close', () => {
  console.log('[users stream] closed');
});
```

When a `change` listener is attached, RawMongo initializes the underlying cursor and starts streaming events automatically.

---

### Async iterator mode

Async iterator mode is ideal when you want clear sequential control.

```js picker
const stream = Mongo.db('app').users.watch([], {
  fullDocument: 'updateLookup',
});

try {
  for await (const change of stream) {
    await processChange(change);
  }
} finally {
  await stream.close();
}
```

This style is excellent for workers because every change is awaited before the next change is processed.

---

### Resume tokens

Each MongoDB change event includes an `_id` field that works as a resume token. RawMongo copies that `_id` into `stream.resumeToken` when a change is read.

```js picker
const token = await cache.get('streams:users:resume-token');

const stream = Mongo.db('app').users.watch([], {
  resumeAfter: token || undefined,
  fullDocument: 'updateLookup',
});

stream.on('change', async (change) => {
  await processChange(change);
  await cache.set('streams:users:resume-token', stream.resumeToken);
});
```

A resume token should be saved only after your application has successfully processed the change.

---

### Common production use cases

#### Cache invalidation

```js picker
const stream = Mongo.db('app').users.watch([
  { $match: { operationType: { $in: ['update', 'replace', 'delete'] } } },
]);

stream.on('change', async (change) => {
  const id = String(change.documentKey?._id || '');
  if (!id) return;

  await cache.delete(`users:${id}`);
  await cache.delete('users:index');
});
```

#### WebSocket broadcast

```js picker
const stream = Mongo.db('app').orders.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', async (change) => {
  ws.to('orders').emit('orders:changed', {
    type: change.operationType,
    order: change.fullDocument,
    key: change.documentKey,
  });
});
```

#### Audit trail

```js picker
const stream = Mongo.db('app').watch([
  {
    $match: {
      'ns.coll': { $in: ['users', 'orders', 'payments'] },
    },
  },
]);

stream.on('change', async (change) => {
  await Mongo.db('audit').events.insertOne({
    source: 'change-stream',
    namespace: change.ns,
    operationType: change.operationType,
    documentKey: change.documentKey,
    observed_at: new Date(),
  });
});
```

#### Search indexing

```js picker
const stream = Mongo.db('app').articles.watch(
  [
    {
      $match: {
        operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
  }
);

for await (const change of stream) {
  if (change.operationType === 'delete') {
    await search.remove(change.documentKey._id);
    continue;
  }

  await search.upsert(change.fullDocument);
}
```

---

### Production checklist

Before running change streams in production, verify:

- Your MongoDB topology supports change streams.
- The MongoDB user has the required privileges for the selected scope.
- Your pipeline filters aggressively enough to avoid noisy application handlers.
- Your handlers are async and non-blocking.
- You store resume tokens after successful processing.
- You listen for `error` and `close` events.
- You close streams during application shutdown.
- You do not broadcast raw sensitive documents to clients.
- You have observability around processed events, errors, lag, and restart counts.

---

### Recommended architecture

For most RawNode applications, use this pattern:

```txt
app boot
  ↓
create stream from Mongo.db(...).collection.watch(...)
  ↓
attach change/error/close handlers
  ↓
handler performs small async work
  ↓
large work goes to queue/job/service
  ↓
save resume token after successful processing
  ↓
close stream on teardown
```

Example service:

```js picker
import { Mongo } from '#rawmongo';

export class UserRealtimeService {
  constructor({ cache, ws, logger = console } = {}) {
    this.cache = cache;
    this.ws = ws;
    this.logger = logger;
    this.stream = null;
  }

  start() {
    this.stream = Mongo.db('app').users.watch([], {
      fullDocument: 'updateLookup',
      comment: 'user realtime service',
    });

    this.stream.on('change', (change) => this.handleChange(change));
    this.stream.on('error', (error) => this.logger.error('[users stream]', error));
    this.stream.on('close', () => this.logger.info('[users stream] closed'));
  }

  async handleChange(change) {
    const id = String(change.documentKey?._id || '');
    if (id && this.cache) {
      await this.cache.delete(`users:${id}`);
    }

    if (this.ws) {
      this.ws.to?.('users')?.emit?.('users:changed', {
        type: change.operationType,
        key: change.documentKey,
      });
    }
  }

  async stop() {
    if (this.stream) {
      await this.stream.close();
      this.stream = null;
    }
  }
}
```

---

### Best practices

#### Filter as early as possible

Prefer this:

```js picker
Mongo.db('app').users.watch([
  { $match: { operationType: { $in: ['insert', 'update'] } } },
]);
```

Instead of this:

```js picker
Mongo.db('app').users.watch().on('change', (change) => {
  if (!['insert', 'update'].includes(change.operationType)) return;
});
```

The first version reduces work before application code sees the event.

#### Keep handlers small

Do not perform heavy synchronous work inside a `change` listener.

Use async I/O, queues, or lightweight delegation.

```js picker
stream.on('change', async (change) => {
  await queue.dispatch('ProcessUserChange', change);
});
```

#### Save resume tokens after success

```js picker
stream.on('change', async (change) => {
  await processChange(change);
  await cache.set('streams:users:resume-token', stream.resumeToken);
});
```

Do not save the resume token before processing succeeds.

#### Close streams on shutdown

```js picker
async function shutdown() {
  await Promise.all([
    usersStream.close(),
    ordersStream.close(),
  ]);

  await Mongo.close();
}
```

---

### When to use ChangeStream

Use ChangeStream when you need:

- Real-time cache invalidation.
- Real-time dashboards.
- Database-driven WebSocket events.
- Audit or compliance capture.
- Search index synchronization.
- Read-model projection.
- Cross-service reaction to database writes.
- Background processing triggered by document changes.

Avoid ChangeStream when:

- A direct application event is enough.
- The workload can be handled synchronously in the original request.
- The deployment does not support change streams.
- You cannot safely process and resume after failures.

---

### Summary

RawMongo ChangeStream turns MongoDB writes into RawNode application behavior.

It gives you a clean, expressive, production-oriented API:

```js picker
Mongo.db('app').users.watch().on('change', handleChange);
```

And it scales from simple collection listeners to database and cluster-wide event processing:

```js picker
Mongo.db('app').watch();
Mongo.watch();
```

It is one of the most important building blocks for real-time RawNode applications.
