# RawNode Editor Studio

Studio is an optional application shell around the existing `<raw-editor>`. It is not a competing document engine.

## Built-in surfaces

- Responsive header, toolbar, canvas, sidebars, status bar.
- Command registry and keyboard-accessible command palette.
- Searchable block inserter from the compiled extension schema.
- Heading outline with block focus.
- Schema-driven block inspector.
- Comment panel and collaboration status.
- Slash-command adapter.
- Retrying autosave coordinator.
- Capability-gated Studio plug-in host.

## Browser ownership

`RawSocketTransport` accepts an existing RawSocketClient instance. Studio never creates a physical WebSocket. The compatibility adapter is a separately imported, explicit legacy option.
