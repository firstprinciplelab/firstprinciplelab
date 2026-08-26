# Manual browser validation

| Check | Procedure | Required observation |
|---|---|---|
| Load | Open the page with DevTools Network visible. | The `.rnv` page, import map, and editor module load without a build artifact. |
| Initial document | Confirm the API request returns the requested document. | The title and blocks match the server document. |
| Editing | Type in a paragraph and wait for autosave. | One logical mutation is queued and acknowledged. |
| Caret | Type in the middle of a marked leaf. | The caret remains at the logical offset after keyed rendering. |
| Selection | Select text across marked leaves. | Selection remains stable through toolbar state updates. |
| IME | Enter text with an IME. | Composition is not split into premature operations. |
| Paste | Paste plain text and formatted HTML. | Input is sanitized and remains inside configured payload limits. |
| Keyboard | Navigate toolbar and blocks without a mouse. | Focus order is visible and commands remain usable. |
| Offline | Disable the network, edit, then reload. | Queued operations remain visible and durable where storage is enabled. |
| Reconnect | Restore the network. | RawSocket reconnects, joins, synchronizes, and replays safely. |
| Listener ownership | Navigate away and back twice. | A server event produces one client callback, not duplicates. |
| Mobile | Test at 320 CSS pixels. | Canvas remains editable and controls do not cover text. |
| Accessibility | Run keyboard and screen-reader checks. | Labels, landmarks, status announcements, and focus are coherent. |
| Cleanup | Remove the editor or navigate away. | Sockets, timers, observers, and listeners are released. |
