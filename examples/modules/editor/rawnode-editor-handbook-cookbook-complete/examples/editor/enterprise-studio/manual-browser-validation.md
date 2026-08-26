# Enterprise Studio Browser Validation Matrix

These checks require a real browser, RawMongo, Redis, the RawNode Unified/WebSocket endpoint, Auth, Access, tenant middleware, and migrated collections. They were not represented as browser-passed by the automated Node validation.

1. Open the same document in two authenticated browser sessions in the same tenant/workspace.
2. Confirm the network panel shows one physical WebSocket per page, owned by RawSocketClient.
3. Confirm the `<raw-editor>` element has no `realtime` attribute and does not create the compatibility WebSocket client.
4. Type, paste, compose with an IME, undo, redo, add an admonition, and move blocks.
5. Verify ACKed transactions leave the offline queue and update the canonical document version.
6. Disconnect the network, make edits, reconnect, and verify replay without duplicate operation IDs.
7. Confirm remote edits, presence, comments, and workflow state arrive without morphing the active canvas.
8. Verify tenant A cannot join, read, comment on, or mutate tenant B documents.
9. Publish a document and confirm the public route contains server-rendered output but no Editor JavaScript.
10. Run keyboard-only and screen-reader checks for toolbar, command palette, panels, focus, labels, and status announcements.
