# Plugin authoring

Plugins require a stable name and may provide version, ordering, registration, boot, and disposal hooks. A plugin receives a scoped context for aliases, renderers, themes, hooks, metrics, and data sources.

Registration should be synchronous and allocation-light. Network or filesystem initialization belongs in `boot()`. Every resource opened by a plugin must be closed in `dispose()`. Plugins must not install process signal handlers or call `process.exit()`.
