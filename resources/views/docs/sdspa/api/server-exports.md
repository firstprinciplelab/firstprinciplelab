---
title: RawNode SDSPA API Reference — Server Package Exports
description: Server-side exports and entrypoints.
docPath: sdspa/api/server-exports
docsSection: sdspa-api
tocDepth: 4
group: server-browser
keywords: api, server package exports
---

# Server Package Exports

This reference documents the current source contract for **Server Package Exports**.

## Primary exports
| Symbol | Role |
| --- | --- |
| `SdspaConfiguration` | Server SDSPA export |
| `SdspaPageDescriptor` | Server SDSPA export |
| `SdspaLayoutDescriptor` | Server SDSPA export |
| `SdspaAssetDescriptor` | Server SDSPA export |
| `SdspaModuleDescriptor` | Server SDSPA export |
| `SdspaProtocol` | Server SDSPA export |
| `SdspaResponseBuilder` | Server SDSPA export |
| `SdspaManager` | Server SDSPA export |
| `SdspaManifest` | Server SDSPA export |
| `SdspaAssetRegistry` | Server SDSPA export |
| `SdspaViewAdapter` | Server SDSPA export |
| `SdspaLiveAdapter` | Server SDSPA export |
| `SdspaSecurityPolicy` | Server SDSPA export |
| `SdspaNavigationPolicy` | Server SDSPA export |
| `SdspaMetrics` | Server SDSPA export |
| `SdspaTrace` | Server SDSPA export |
| `SdspaHealth` | Server SDSPA export |
| `SdspaDiagnostics` | Server SDSPA export |
| `SdspaServiceProvider` | Server SDSPA export |

The default export of `src/sdspa/index.js` is `SdspaManager`. The index also re-exports compatibility, core, contracts, errors, protocol, server, assets, security, observability, console, and the service provider.

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [API Reference](/docs/1.x/sdspa/api)
- [Browser Package Exports](/docs/1.x/sdspa/api/browser-exports)
- [Router APIs](/docs/1.x/sdspa/api/router)
- [Response APIs](/docs/1.x/sdspa/api/response)
