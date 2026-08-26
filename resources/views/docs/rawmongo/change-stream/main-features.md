---
title: Main Features
description: Complete production reference for RawMongo ChangeStream, including watch scopes, EventEmitter mode, async iteration, resume tokens, options, lifecycle, and production recipes.
canonical: /docs/1.x/rawmongo/change-stream/features
---


RawMongo ChangeStream provides real-time database event streaming for RawNode applications.

It wraps MongoDB `$changeStream` aggregation in a clean RawMongo class that supports both **EventEmitter** and **async iterator** consumption patterns.

```js picker
const stream = Mongo.db('app').users.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', async (change) => {
  await processChange(change);
});
```

This page is the production reference for using ChangeStream in RawNode applications.

---

### Feature summary

| Feature | Description |
|---|---|
| Collection watch | Watch one collection through `collection.watch()` |
| Database watch | Watch all changes in a database through `db.watch()` |
| Cluster watch | Watch all changes visible to the client through `client.watch()` or `Mongo.watch()` |
| EventEmitter mode | Use `change`, `error`, and `close` listeners |
| Async iterator mode | Use `for await (const change of stream)` |
| Manual cursor methods | Use `next()` and `hasNext()` |
| Resume token tracking | Latest event `_id` is stored as `stream.resumeToken` |
| Pipeline filtering | Use MongoDB aggregation stages after `$changeStream` |
| Full document options | Pass `fullDocument` and other change-stream options |
| Graceful close | `stream.close()` closes the underlying cursor and emits `close` |
| RawMongo integration | Works from `Mongo.db()`, `Mongo.collection()`, `Mongo.rawDb()`, `Mongo.client()`, and `Mongo.watch()` |

---

### Importing

Inside RawNode:

```js picker
import { Mongo, ChangeStream } from '#rawmongo';
```

In standalone package usage, use the package import path selected for your RawMongo package:

```js picker
import { Mongo, ChangeStream } from '@rawnode/rawmongo';
```

The most common usage does not require importing `ChangeStream` directly. You usually create streams through `watch()`.

```js picker
const stream = Mongo.db('app').users.watch();
```

---

### Core definition

A RawMongo `ChangeStream` is created with:

```js picker
new ChangeStream(parent, pipeline, options);
```

The parent can be:

- A `Collection` instance.
- A `Db` instance.
- A `MongoClient` instance.

RawMongo detects the parent type and creates the correct underlying aggregation cursor.

```txt
Collection parent  → collection-level $changeStream
Db parent          → database-level $changeStream
MongoClient parent → cluster-level $changeStream
```

Most application code should use the public `watch()` entry points instead of constructing `ChangeStream` manually.

---

### Entry point: collection-level watch

#### Signature

```js picker
collection.watch(pipeline = [], options = {})
```

#### Example

```js picker
const db = Mongo.db('app');

const stream = db.users.watch(
  [
    {
      $match: {
        operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
    comment: 'users change stream',
  }
);

stream.on('change', async (change) => {
  await handleUserChange(change);
});
```

#### Best for

- User profile changes.
- Order updates.
- Inventory changes.
- Cache invalidation for one collection.
- Search sync for one collection.
- Realtime dashboards focused on one resource type.

---

### Entry point: database-level watch

#### Signature

```js picker
db.watch(pipeline = [], options = {})
```

#### Example

```js picker
const stream = Mongo.db('app').watch(
  [
    {
      $match: {
        'ns.coll': { $in: ['users', 'orders', 'payments'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
  }
);

stream.on('change', async (change) => {
  switch (change.ns.coll) {
    case 'users':
      return handleUserChange(change);

    case 'orders':
      return handleOrderChange(change);

    case 'payments':
      return handlePaymentChange(change);
  }
});
```

#### Best for

- Services that own a database.
- Multi-collection audit pipelines.
- Centralized cache invalidation.
- Database-level data synchronization.
- Bounded realtime systems with a small set of watched collections.

---

### Entry point: cluster-level watch

#### Signatures

```js picker
Mongo.client().watch(pipeline = [], options = {})
Mongo.watch(pipeline = [], options = {})
```

#### Example

```js picker
const stream = Mongo.watch(
  [
    {
      $match: {
        'ns.db': { $in: ['app', 'commerce'] },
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

#### Best for

- Platform-level audit systems.
- Observability services.
- Cross-database replication logic.
- Infrastructure tooling.
- Multi-tenant systems where one process observes multiple databases.

#### Production warning

Cluster-level streams can be noisy. Always filter aggressively and ensure the MongoDB user is authorized for the selected scope.

---

### EventEmitter consumption

RawMongo ChangeStream extends Node.js `EventEmitter`.

```js picker
const stream = Mongo.db('app').users.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', async (change) => {
  await processChange(change);
});

stream.on('error', (error) => {
  console.error('stream error:', error);
});

stream.on('close', () => {
  console.log('stream closed');
});
```

#### Supported events

| Event | When it fires |
|---|---|
| `change` | A change event is read from the underlying cursor |
| `error` | Streaming fails while the stream is still open |
| `close` | `stream.close()` is called |

#### Auto-start behavior

When the first `change` listener is added, RawMongo initializes the cursor and starts streaming automatically.

```js picker
const stream = db.users.watch();

// Cursor starts when this listener is added.
stream.on('change', handleChange);
```

---

### Async iterator consumption

RawMongo ChangeStream implements `Symbol.asyncIterator`.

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

#### Best for workers

Async iteration naturally processes one change at a time:

```txt
read change
  ↓
await handler
  ↓
read next change
```

This is helpful when ordering matters or when you want simple backpressure.

---

### Manual `next()` and `hasNext()`

ChangeStream also exposes cursor-like methods.

```js picker
const stream = Mongo.db('app').users.watch();

while (await stream.hasNext()) {
  const change = await stream.next();
  await processChange(change);
}
```

#### `next()`

```js picker
const change = await stream.next();
```

`next()` initializes the underlying cursor if needed, reads the next change, updates `stream.resumeToken` when a change `_id` exists, and returns the change document.

#### `hasNext()`

```js picker
const available = await stream.hasNext();
```

`hasNext()` initializes the cursor if needed and delegates to the underlying cursor.

---

### Pipeline filtering

The first stage in a RawMongo change stream is automatically built as `$changeStream`. Your `pipeline` entries are appended after it.

```js picker
const stream = db.users.watch([
  {
    $match: {
      operationType: { $in: ['insert', 'update'] },
    },
  },
  {
    $project: {
      operationType: 1,
      fullDocument: 1,
      documentKey: 1,
      ns: 1,
    },
  },
]);
```

#### Recommended filters

Filter by operation type:

```js picker
{ $match: { operationType: { $in: ['insert', 'update', 'delete'] } } }
```

Filter by collection in database-level watch:

```js picker
{ $match: { 'ns.coll': { $in: ['users', 'orders'] } } }
```

Filter by database in cluster-level watch:

```js picker
{ $match: { 'ns.db': { $in: ['app', 'analytics'] } } }
```

Filter by updated fields:

```js picker
{
  $match: {
    'updateDescription.updatedFields.status': { $exists: true },
  },
}
```

---

### Options

ChangeStream accepts an options object.

```js picker
const stream = db.users.watch([], {
  fullDocument: 'updateLookup',
  resumeAfter: savedToken,
  comment: 'users stream',
  batchSize: 100,
  maxTimeMS: 1000,
});
```

#### Common options

| Option | Purpose |
|---|---|
| `fullDocument` | Controls whether updated/replaced documents are returned, commonly `updateLookup` |
| `resumeAfter` | Resume from a previously saved resume token |
| `startAfter` | Accepted as an initial token source by the current facade; see compatibility note below |
| `batchSize` | Cursor batch sizing hint |
| `comment` | Add traceable command metadata |
| `readPreference` | Passed through execution option handling when applicable |
| `session` | Pass a RawMongo session when needed |

#### Compatibility note on `startAfter`

The current RawMongo ChangeStream stores `options.resumeAfter || options.startAfter` as the initial `resumeToken` and injects that token into `$changeStream.resumeAfter`. Use `resumeAfter` for the clearest current behavior.

---

### Full document lookup

Use `fullDocument: 'updateLookup'` when your handler needs the complete updated document.

```js picker
const stream = db.users.watch(
  [{ $match: { operationType: { $in: ['insert', 'update', 'replace'] } } }],
  { fullDocument: 'updateLookup' }
);

stream.on('change', async (change) => {
  const user = change.fullDocument;
  if (!user) return;

  await cache.set(`users:${user._id}`, user);
});
```

For delete operations, the full document is generally not available. Use `change.documentKey`.

```js picker
stream.on('change', async (change) => {
  if (change.operationType === 'delete') {
    await cache.delete(`users:${change.documentKey._id}`);
  }
});
```

---

### Resume tokens

RawMongo updates `stream.resumeToken` when a change is returned by `next()`.

```js picker
const stream = db.users.watch([], {
  resumeAfter: await cache.get('streams:users:resume'),
});

stream.on('change', async (change) => {
  await processChange(change);

  // Save only after successful processing.
  await cache.set('streams:users:resume', stream.resumeToken);
});
```

#### Correct resume-token pattern

```txt
read change
  ↓
process successfully
  ↓
save stream.resumeToken
```

#### Incorrect pattern

```txt
read change
  ↓
save token immediately
  ↓
processing fails
  ↓
change may be skipped on restart
```

---

### Graceful close

`close()` marks the stream closed, closes the underlying cursor, and emits `close`.

```js picker
await stream.close();
```

Use graceful close during application shutdown.

```js picker
const streams = new Set();

function track(stream) {
  streams.add(stream);
  stream.on('close', () => streams.delete(stream));
  return stream;
}

track(Mongo.db('app').users.watch());
track(Mongo.db('app').orders.watch());

async function shutdown() {
  for (const stream of streams) {
    await stream.close();
  }

  await Mongo.close();
}

process.on('SIGTERM', () => {
  shutdown().catch((error) => {
    console.error('shutdown failed:', error);
    process.exitCode = 1;
  });
});
```

---

### Error handling

Always register an `error` listener in EventEmitter mode.

```js picker
stream.on('error', async (error) => {
  logger.error('[change-stream] failed', {
    message: error.message,
    resumeToken: stream.resumeToken,
  });
});
```

For worker-style code, wrap async iteration in `try/catch`.

```js picker
try {
  for await (const change of stream) {
    await processChange(change);
  }
} catch (error) {
  logger.error('[change-stream] worker failed', error);
} finally {
  await stream.close();
}
```

---

### Reconnect pattern

A production worker usually stores the latest successfully processed token and restarts from it.

```js picker
async function runUsersStream({ cache, logger = console }) {
  let stopped = false;
  let stream = null;

  async function start() {
    const resumeAfter = await cache.get('streams:users:resume-token');

    stream = Mongo.db('app').users.watch([], {
      resumeAfter: resumeAfter || undefined,
      fullDocument: 'updateLookup',
      comment: 'users stream worker',
    });

    try {
      for await (const change of stream) {
        await processUserChange(change);
        await cache.set('streams:users:resume-token', stream.resumeToken);
      }
    } catch (error) {
      if (!stopped) {
        logger.error('[users stream] restarting after error', error);
        await stream.close().catch(() => {});
        await start();
      }
    }
  }

  await start();

  return async function stop() {
    stopped = true;
    if (stream) await stream.close();
  };
}
```

This example is intentionally simple. In larger systems, add exponential backoff and circuit-breaker behavior around restart attempts.

---

### Backpressure guidance

Change streams can produce changes faster than your application can process them.

#### Sequential processing

Use async iteration when every change must be processed in order.

```js picker
for await (const change of stream) {
  await processChange(change);
}
```

#### Bounded concurrency

When ordering is not critical, use a small in-memory worker pool.

```js picker
const inFlight = new Set();
const maxInFlight = 16;

for await (const change of stream) {
  while (inFlight.size >= maxInFlight) {
    await Promise.race(inFlight);
  }

  const task = processChange(change).finally(() => inFlight.delete(task));
  inFlight.add(task);
}

await Promise.all(inFlight);
```

#### Avoid unbounded listeners

This is risky under high write volume:

```js picker
stream.on('change', async (change) => {
  await processChange(change);
});
```

EventEmitter mode is convenient, but it does not automatically limit concurrent handler work. For high-volume streams, prefer async iteration or explicit queueing.

---

### Cache invalidation recipe

```js picker
const stream = Mongo.db('app').users.watch(
  [
    {
      $match: {
        operationType: { $in: ['update', 'replace', 'delete'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
    comment: 'users cache invalidation',
  }
);

stream.on('change', async (change) => {
  const id = String(change.documentKey?._id || '');
  if (!id) return;

  await cache.delete(`users:${id}`);
  await cache.delete('users:list');
});
```

---

### WebSocket broadcast recipe

```js picker
const stream = Mongo.db('app').orders.watch([], {
  fullDocument: 'updateLookup',
  comment: 'orders websocket broadcast',
});

stream.on('change', async (change) => {
  const payload = {
    type: change.operationType,
    namespace: change.ns,
    key: change.documentKey,
    document: change.fullDocument || null,
  };

  ws.to('orders').emit('orders:changed', payload);
});
```

#### Security note

Do not blindly broadcast raw change documents to browsers. Project or sanitize fields first.

```js picker
function publicOrderPayload(change) {
  const order = change.fullDocument || {};

  return {
    type: change.operationType,
    id: order._id || change.documentKey?._id,
    status: order.status,
    updated_at: order.updated_at,
  };
}
```

---

### Audit recipe

```js picker
const stream = Mongo.db('app').watch(
  [
    {
      $match: {
        operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
        'ns.coll': { $in: ['users', 'orders', 'payments'] },
      },
    },
  ],
  {
    fullDocument: 'updateLookup',
    comment: 'application audit stream',
  }
);

for await (const change of stream) {
  await Mongo.db('audit').events.insertOne({
    source: 'rawmongo-change-stream',
    namespace: change.ns,
    operationType: change.operationType,
    documentKey: change.documentKey,
    observed_at: new Date(),
  });
}
```

---

### Search indexing recipe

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
    await search.remove(String(change.documentKey._id));
    continue;
  }

  if (change.fullDocument) {
    await search.upsert({
      id: String(change.fullDocument._id),
      title: change.fullDocument.title,
      body: change.fullDocument.body,
      updated_at: change.fullDocument.updated_at,
    });
  }
}
```

---

### Metrics recipe

```js picker
const metrics = {
  processed: 0,
  errors: 0,
  lastChangeAt: null,
  resumeToken: null,
};

const stream = Mongo.db('app').users.watch([], {
  fullDocument: 'updateLookup',
});

stream.on('change', async (change) => {
  metrics.processed++;
  metrics.lastChangeAt = new Date();

  try {
    await processChange(change);
    metrics.resumeToken = stream.resumeToken;
  } catch (error) {
    metrics.errors++;
    throw error;
  }
});
```

Expose these values through your RawNode metrics endpoint or logger.

Recommended counters and gauges:

| Metric | Type | Meaning |
|---|---|---|
| `rawmongo_change_stream_processed_total` | Counter | Number of processed change events |
| `rawmongo_change_stream_errors_total` | Counter | Number of stream or handler errors |
| `rawmongo_change_stream_restarts_total` | Counter | Number of stream restarts |
| `rawmongo_change_stream_last_change_timestamp` | Gauge | Last observed change timestamp |
| `rawmongo_change_stream_in_flight` | Gauge | Number of handler tasks currently running |

---

### RawNode service integration pattern

```js picker
export class OrdersRealtimeProvider {
  static dependencies = ['app'];
  static priority = 30;

  constructor(app) {
    this.app = app;
    this.stream = null;
  }

  async boot() {
    const logger = this.app.resolve('logger') || console;
    const ws = this.app.resolve('ws');

    this.stream = Mongo.db('commerce').orders.watch([], {
      fullDocument: 'updateLookup',
      comment: 'orders realtime provider',
    });

    this.stream.on('change', async (change) => {
      const order = change.fullDocument;
      if (!order) return;

      ws.to('orders').emit('orders:changed', {
        id: order._id,
        status: order.status,
      });
    });

    this.stream.on('error', (error) => {
      logger.error('[orders realtime]', error);
    });
  }

  async tearDown() {
    if (this.stream) {
      await this.stream.close();
      this.stream = null;
    }
  }
}
```

---

### Security guidance

Change streams can expose sensitive document contents.

Production services should:

- Use the narrowest watch scope possible.
- Use least-privilege MongoDB users.
- Filter events with `$match`.
- Project only required fields when possible.
- Never send raw change documents directly to clients.
- Redact secrets, tokens, passwords, payment details, and private profile fields.
- Avoid logging full `fullDocument` payloads unless the logs are protected and retention is controlled.

Example safe projection:

```js picker
const stream = db.users.watch([
  {
    $project: {
      operationType: 1,
      documentKey: 1,
      ns: 1,
      'fullDocument._id': 1,
      'fullDocument.name': 1,
      'fullDocument.role': 1,
      'fullDocument.updated_at': 1,
    },
  },
]);
```

---

### Performance guidance

#### Prefer narrow scopes

Prefer collection-level watch over database-level watch when only one collection matters.

```js picker
// Best when only users matter
Mongo.db('app').users.watch();

// Broader than needed if only users matter
Mongo.db('app').watch();
```

#### Use `$match`

Filtering in the pipeline avoids unnecessary application work.

#### Keep handlers async

Avoid CPU-heavy synchronous work inside `change` handlers.

#### Use worker queues for large jobs

If one change event can trigger expensive work, enqueue that job and acknowledge the stream handler quickly.

```js picker
stream.on('change', async (change) => {
  await jobs.dispatch('RebuildUserProjection', {
    id: change.documentKey._id,
    resumeToken: stream.resumeToken,
  });
});
```

#### Store resume tokens efficiently

Use a durable store for production resume tokens. Cache is convenient, but durable storage may be better for critical pipelines.

---

### Testing strategies

#### Unit test handlers directly

```js picker
await handleUserChange({
  operationType: 'update',
  documentKey: { _id: userId },
  fullDocument: { _id: userId, active: true },
});
```

#### Test stream wiring with a fake emitter

```js picker
import { EventEmitter } from 'node:events';

const fakeStream = new EventEmitter();
fakeStream.close = async () => fakeStream.emit('close');

wireUserStream(fakeStream, { cache, logger });

fakeStream.emit('change', {
  operationType: 'delete',
  documentKey: { _id: userId },
});
```

#### Integration test against MongoDB

For end-to-end tests, use a MongoDB deployment that supports change streams, write documents, and assert that the stream observes them.

---

### API reference

#### `ChangeStream`

```js picker
new ChangeStream(parent, pipeline = [], options = {})
```

| Parameter | Type | Description |
|---|---|---|
| `parent` | `MongoClient` / `Db` / `Collection` | Determines watch scope |
| `pipeline` | `Array` | Aggregation stages appended after `$changeStream` |
| `options` | `Object` | Change stream and cursor options |

#### Properties

| Property | Description |
|---|---|
| `parent` | Original parent object |
| `pipeline` | User-provided pipeline |
| `options` | User-provided options |
| `cursor` | Underlying aggregation cursor after initialization |
| `isClosed` | Whether `close()` has been called |
| `resumeToken` | Latest observed resume token |

#### Methods

| Method | Description |
|---|---|
| `next()` | Read the next change and update `resumeToken` |
| `hasNext()` | Check whether another change is available |
| `[Symbol.asyncIterator]()` | Consume stream with `for await` |
| `close()` | Close the stream and emit `close` |

#### Events

| Event | Description |
|---|---|
| `change` | Emitted for each change document |
| `error` | Emitted if streaming fails while open |
| `close` | Emitted after `close()` |

---

### Compatibility notes

RawMongo ChangeStream is designed around the same practical mental model as MongoDB native-driver change streams:

```txt
Collection.watch()
Db.watch()
MongoClient.watch()
```

RawMongo additionally exposes shell/facade-friendly usage:

```js picker
Mongo.db('app').users.watch();
Mongo.db('app').watch();
Mongo.watch();
```

Feature availability still depends on MongoDB deployment, server version, topology, and privileges. Transactions, change streams, and cluster-level operations are deployment-dependent features.

---

### Troubleshooting

#### No events are arriving

Check:

- The deployment supports change streams.
- The watched database/collection is receiving writes.
- The pipeline is not filtering out all events.
- The stream has been consumed with `on('change')`, `next()`, or `for await`.
- The MongoDB user has the required privileges.

#### Events arrive but `fullDocument` is missing

Use:

```js picker
{ fullDocument: 'updateLookup' }
```

Also remember that delete operations usually do not include the deleted document.

#### Stream stops after an error

Listen for `error`, close the stream, and restart from the latest saved resume token.

#### Duplicate processing after restart

Save the resume token only after successful processing. Make handlers idempotent when possible.

#### Too many events

Use collection-level watch or add `$match` stages to filter by database, collection, operation type, or updated field.

---

### Production checklist

- Use collection-level streams when possible.
- Use database-level streams only when multiple collections are required.
- Use cluster-level streams only for platform/infrastructure use cases.
- Filter with `$match` early.
- Use `fullDocument: 'updateLookup'` only when needed.
- Save resume tokens after successful processing.
- Make handlers idempotent.
- Add `error` and `close` handlers.
- Close streams during teardown.
- Avoid heavy synchronous CPU work inside handlers.
- Add metrics for processed events, errors, restarts, and lag.
- Sanitize data before broadcasting to clients.
- Verify deployment support and MongoDB privileges.

---

### Complete example

```js picker
import { Mongo } from '#rawmongo';

export class UsersChangeStreamWorker {
  constructor({ cache, logger = console } = {}) {
    this.cache = cache;
    this.logger = logger;
    this.stream = null;
    this.stopped = false;
  }

  async start() {
    const resumeAfter = await this.cache?.get?.('streams:users:resume-token');

    this.stream = Mongo.db('app').users.watch(
      [
        {
          $match: {
            operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
          },
        },
      ],
      {
        resumeAfter: resumeAfter || undefined,
        fullDocument: 'updateLookup',
        comment: 'users change stream worker',
      }
    );

    try {
      for await (const change of this.stream) {
        await this.handleChange(change);
        await this.cache?.set?.('streams:users:resume-token', this.stream.resumeToken);
      }
    } catch (error) {
      if (!this.stopped) {
        this.logger.error('[UsersChangeStreamWorker] failed', error);
        throw error;
      }
    }
  }

  async handleChange(change) {
    const id = String(change.documentKey?._id || '');

    if (id) {
      await this.cache?.delete?.(`users:${id}`);
    }

    if (change.fullDocument) {
      await this.cache?.set?.(`users:${change.fullDocument._id}`, change.fullDocument);
    }
  }

  async stop() {
    this.stopped = true;

    if (this.stream) {
      await this.stream.close();
      this.stream = null;
    }
  }
}
```

---

### Summary

RawMongo ChangeStream gives RawNode applications a clean real-time database event layer.

Use it to transform MongoDB writes into production application workflows:

```js picker
Mongo.db('app').users.watch().on('change', handleChange);
```

Use collection-level streams for focused realtime behavior, database-level streams for multi-collection services, and cluster-level streams for platform-wide workflows.

With resume tokens, async iteration, EventEmitter mode, scoped watch APIs, and RawNode integration, ChangeStream is the foundation for database-driven realtime systems in RawMongo.
