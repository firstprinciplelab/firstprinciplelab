---
title: RawNode SDSPA API Reference — API Reference
description: Canonical SDSPA API reference index.
docPath: sdspa/api
docsSection: sdspa-api
tocDepth: 4
group: server-browser
keywords: api, api reference
---

# API Reference

This reference documents the current source contract for **API Reference**.

The API reference is organized by server/browser runtime, definitions, descriptors, configuration/protocol, and Studio tooling. Use the handbook for learning sequence and this section for exact names.

## Stability rules
- Protocol version 3 is canonical; version 2 remains supported.
- Compatibility aliases are documented as aliases, not separate implementations.
- Application examples must use symbols present in the uploaded sources.
- Internal methods beginning with `_` are not presented as public authoring APIs.

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Server Package Exports](/docs/1.x/sdspa/api/server-exports)
- [Browser Package Exports](/docs/1.x/sdspa/api/browser-exports)
- [Router APIs](/docs/1.x/sdspa/api/router)
