# Architecture

```text
RawEditor / API / WebSocket / Console
                  │
           Protocol + Context
                  │
     Authentication / Authorization
                  │
          EditorEngine façade
                  │
         EditorUnitOfWork kernel
      ┌───────────┼───────────┐
      │           │           │
    Schema     Operation    Revision
      │           │           │
      └───────────┼───────────┘
                  │
        RawMongo compare-and-swap
                  │
  ┌───────────────┼────────────────┐
  │               │                │
Document      Operation ledger    Outbox
  │               │                │
  └───────────────┼────────────────┘
                  │
     Cache / Events / Realtime / Audit
```

## Compatibility façade

`EditorEngine`, the service provider, current routes, and `<raw-editor>` remain the compatibility façade. New application, policy, protocol, history, and observability components sit behind that surface.

## Mutation lifecycle

1. Normalize the operation and replace caller-supplied audit identity with server context.
2. Check operation size and schema policy.
3. Look up the scoped operation identity.
4. Return a prior committed result, reject an altered payload, wait for an active lease, or atomically claim an expired lease.
5. Load the authoritative document directly from persistence for the mutation path.
6. Apply a deterministic operation and produce its inverse.
7. Reserve the operation identity.
8. Compare-and-swap the document version and append the operation ID to the bounded recovery window.
9. Save a periodic revision, enqueue the durable event, and complete the ledger record.
10. Warm cache and emit non-critical events after the engine receives the committed result.

When RawMongo transactions are available, steps 7–9 share a transaction. The fallback remains recoverable through operation leases, the document's bounded recent-operation window, idempotent revisions, and unique outbox identity.

## Read lifecycle

Reads may use the versioned cache. Writes never use cache state to validate a version. Cache keys include tenant, workspace, and document identity.

## Schema lifecycle

Built-in blocks and marks are registered first, followed by tagged application extensions. The schema validates duplicate registration, compiles its migration graph, and freezes after boot in normal profiles. Unknown blocks preserve their original data.

## Realtime lifecycle

The bridge authenticates connection context, scopes room names by tenant/workspace/document, authorizes join, records membership, replays version gaps, acknowledges operations, throttles cursor updates, bounds queues, and removes every listener during teardown.

## Client lifecycle

`RawEditorState` retains two documents:

- the committed server document; and
- an optimistic projection created by replaying pending operations.

Acknowledgements remove one operation and rebase later operations. Remote operations update the committed base and replay local pending work. Keyed rendering updates only changed blocks and preserves focus, selection, composition, and scroll anchors.

## Non-blocking rules

- no synchronous filesystem operations in runtime paths;
- bounded request, operation, block, render, queue, replay, history, and metadata sizes;
- streaming render/export paths;
- cooperative yielding for large render work;
- abort propagation through request and render boundaries;
- WebSocket backpressure and bounded offline queues; and
- outbox/event failures isolated from already committed document writes.
