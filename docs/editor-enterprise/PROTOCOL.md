# RawNode Editor Protocol v3

Every realtime message is an envelope with `protocol: "rawnode.editor"`, `version`, `type`, `requestId`, `documentId`, `payload`, and `timestamp`.

## Client events

- `editor:join` — opens document presence and returns a snapshot.
- `editor:leave` — removes presence and room membership.
- `editor:sync` — requests transactions after a known server version.
- `editor:transact` — commits an immutable transaction with ACK.
- `editor:presence` — publishes ephemeral cursor/selection state.
- `editor:comment` — creates, replies to, resolves, or reopens a thread.

## Server events

- `editor:sync`, `editor:sync:delta`
- `editor:transaction`
- `editor:presence`
- `editor:comment`

Protocol v1 and v2 documents are accepted at read boundaries and migrated to v3. Unknown future versions are rejected rather than guessed.
