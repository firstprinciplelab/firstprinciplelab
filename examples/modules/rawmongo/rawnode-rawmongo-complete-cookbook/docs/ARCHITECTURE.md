# RawMongo Architecture and Layer Boundaries

```text
RawNode request / console / worker
        │
        ▼
Foundation RawMongoServiceProvider + MongoContext
        │
        ├── application helpers / service bindings
        ├── health / metrics / commands / middleware
        ▼
ORM and enterprise persistence
Model → QueryBuilder / Repository → UnitOfWork → Audit + Outbox
        │
        ▼
Core driver operation runtime
command descriptor → operation context → deadline → topology selection
→ pool checkout → wire delivery → server result → acknowledged boundary
→ post-ack actions
        │
        ▼
RawBSON + MongoDB OP_MSG transport
        │
        ▼
MongoDB standalone / replica set / sharded deployment
```

## Non-blocking guarantees to preserve

- No synchronous filesystem work in request/command hot paths.
- Bounded connection, wait, outbound, inbound, cursor, relation, event and diagnostic queues.
- Absolute deadlines propagate rather than resetting at every layer.
- Socket backpressure and frame memory admission are explicit.
- Large loops and message processing yield cooperatively where the current runtime provides budgets.
- Streams are used for cursor and GridFS workloads rather than unbounded materialization.
- Owned resources expose deterministic `close()` and, where implemented, async disposal.

## Commit boundary

```text
notAdmitted → queued → written → possiblyExecuted/serverRejected
                                   │
                                   ├── outcomeUnknown: reconcile, do not guess
                                   └── acknowledged: database work is committed
                                                       │
                                                       └── post-ack cache/codec/observer callbacks
```

An error after `acknowledged` may fail application post-processing, but it must never make the database command eligible for replay.
