# Editor Enterprise Migration

## Compatibility contract

Protocol v1 and v2 documents remain readable. New writes use protocol v3 and stable nested block identities. The existing Editor service provider and repositories remain the source of truth.

## Deployment order

1. Deploy server code capable of reading v1/v2/v3.
2. Register `EditorStudioServiceProvider` after the existing `EditorServiceProvider`.
3. Publish Studio assets and import-map entries.
4. Enable `/editor` WebSocket routes in one canary process.
5. Upgrade browser clients to `RawSocketTransport`; do not enable the native compatibility adapter unless an old deployment requires it.
6. Enable v3 writes after mixed-version read validation.
7. Compact or migrate historical snapshots asynchronously.

## Rollback

Keep v2 snapshots/outbox events during the migration window. Disabling Studio and v3 writes does not require removing the enterprise package; the old Editor surfaces remain exported. Documents containing nested v3-only nodes must be flattened or rendered read-only before a server rollback that cannot read v3.
