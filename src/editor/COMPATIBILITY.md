# RawNode Editor v1 Compatibility Contract

## Preserved public API

The upgrade retains the v1 exports, document shape, default block definitions, renderer article wrapper, controller, service provider, route registration, WebSocket bridge, and generator command. Enterprise exports are additive.

## Preserved operations

The following operation names and core payload fields remain unchanged:

| Operation | Compatibility behavior |
|---|---|
| `insert_block` | Inserts a normalized block at the requested index. |
| `update_block` | Applies a patch while preserving block identity. |
| `remove_block` | Removes a block and preserves the non-empty-document invariant. |
| `move_block` | Moves a block to a bounded destination index. |
| `replace_document` | Replaces document content while retaining authoritative identity and version fields. |
| `set_meta` | Merges sanitized metadata. |

Additive protocol-v2 operations do not alter v1 payload interpretation.

## Preserved routes

The compatibility routes remain under the configured prefix, `/api/editor` by default:

```text
GET    /api/editor/:id
POST   /api/editor/:id
POST   /api/editor/:id/ops
GET    /api/editor/:id/render
```

Additional create, delete, health, replay, history, revision, restore, and versioned operation routes are additive.

## Preserved browser contract

`<raw-editor>` retains the original document, endpoint, readonly, realtime, realtime URL, and actor configuration. Existing application code can continue to load the same module path. The internal renderer is now keyed rather than replacing the complete editing tree.

## Preserved events

Existing `editor:document:*`, operation, schema-created, and realtime event names remain valid. Durable outbox records supplement event delivery; they do not rename existing application events.

## Profile behavior

### `compat`

- read-time document creation remains enabled;
- missing render targets may return empty HTML;
- authentication is optional;
- authorization defaults to allow;
- legacy whole-document save remains available; and
- realtime joins may create documents.

### `production`

- read-time and join-time creation are disabled;
- authentication is required;
- authorization defaults to deny;
- whole-document replacement is version-aware;
- missing documents return structured 404 errors; and
- the outbox worker is enabled by default.

These are profile choices, not silent changes to the compatibility profile.

## Deliberate security corrections

The following unsafe behavior is intentionally not preserved:

- A client-supplied actor ID cannot override authenticated server context.
- A route document ID cannot be replaced by a mismatching body document ID.
- Reusing one operation ID for a different mutation fails with `EDITOR_OPERATION_ID_REUSED`.
- Unsafe or repeatedly encoded URL schemes are rejected.
- Prototype-pollution keys are stripped from nested metadata.
- Unauthorized realtime clients cannot allocate or mutate document rooms.
- Unbounded request bodies and unbounded client/realtime queues are rejected.
- Unknown blocks are preserved instead of being silently converted to paragraphs.

## Storage compatibility

Existing v1 documents are normalized on read. `schemaVersion` defaults to `1` when absent. Existing operation/revision data remains readable. The enterprise migration adds compound indexes and the outbox collection without deleting existing collections.

Before applying unique indexes to a database with historical duplicate operation IDs or revisions, run `editor:doctor`, inspect duplicates, and resolve them deliberately.

## Rollback

The installer creates a backup before overwriting framework files. Database indexes added by the enterprise migration have stable names and a reversible `down()` method. New fields are additive, so older code can continue reading document bodies, although it will not understand v2 operations or enterprise outbox records.
