---
title: Live and SDSPA
description: Combine HTTP navigation with realtime component actions.
toc: true
tocDepth: 3
---

# Live and SDSPA

The two runtimes have separate responsibilities.

```text
HTTP + SDSPA
    owns Markdown page navigation and delivery

WebSocket + Live
    owns interactive component operations
```

## Navigation transaction

SDSPA loads required styles, imports required page modules, unmounts the outgoing page, commits the DOM and head, mounts the new page, restores history/scroll/focus, and then emits `page:ready`.

## One socket

The physical WebSocket remains pooled and owned by RawSocketClient across compatible SDSPA transitions.
