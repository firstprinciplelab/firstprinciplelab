---
title: RawNode SDSPA API Reference — SdspaPageDescriptor
description: Complete page descriptor envelope.
docPath: sdspa/api/page-descriptor
docsSection: sdspa-api
tocDepth: 4
group: descriptors
keywords: api, sdspapagedescriptor
---

# SdspaPageDescriptor

This reference documents the current source contract for **SdspaPageDescriptor**.

## Fields
| Field | Contract |
| --- | --- |
| `protocolVersion` | Normalized, immutable value in the current source |
| `requestId` | Normalized, immutable value in the current source |
| `traceId` | Normalized, immutable value in the current source |
| `navigationId` | Normalized, immutable value in the current source |
| `buildId` | Normalized, immutable value in the current source |
| `importMapBuildId` | Normalized, immutable value in the current source |
| `importMapHash` | Normalized, immutable value in the current source |
| `url` | Normalized, immutable value in the current source |
| `canonicalUrl` | Normalized, immutable value in the current source |
| `status` | Normalized, immutable value in the current source |
| `target` | Normalized, immutable value in the current source |
| `layoutTarget` | Normalized, immutable value in the current source |
| `layout` | Normalized, immutable value in the current source |
| `id` | Normalized, immutable value in the current source |
| `title` | Normalized, immutable value in the current source |
| `titleStrategy` | Normalized, immutable value in the current source |
| `kind` | Normalized, immutable value in the current source |
| `component` | Normalized, immutable value in the current source |
| `view` | Normalized, immutable value in the current source |
| `format` | Normalized, immutable value in the current source |
| `html` | Normalized, immutable value in the current source |
| `documentHtml` | Normalized, immutable value in the current source |
| `document` | Normalized, immutable value in the current source |
| `head` | Normalized, immutable value in the current source |
| `regions` | Normalized, immutable value in the current source |
| `assets` | Normalized, immutable value in the current source |
| `modules` | Normalized, immutable value in the current source |
| `state` | Normalized, immutable value in the current source |
| `redirect` | Normalized, immutable value in the current source |
| `errors` | Normalized, immutable value in the current source |
| `morph` | Normalized, immutable value in the current source |
| `preserveScroll` | Normalized, immutable value in the current source |
| `history` | Normalized, immutable value in the current source |
| `cache` | Normalized, immutable value in the current source |
| `prefetch` | Normalized, immutable value in the current source |
| `hydration` | Normalized, immutable value in the current source |
| `transition` | Normalized, immutable value in the current source |
| `focus` | Normalized, immutable value in the current source |
| `scroll` | Normalized, immutable value in the current source |
| `shellMode` | Normalized, immutable value in the current source |
| `componentOnly` | Normalized, immutable value in the current source |
| `security` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `createdAt` | Normalized, immutable value in the current source |
| `generatedAt` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

The page descriptor is the authoritative destination envelope shared by server and browser.

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaFormDefinition](/docs/1.x/sdspa/api/form-definition)
- [SdspaIntegrationDefinition](/docs/1.x/sdspa/api/integration-definition)
- [Asset Descriptor](/docs/1.x/sdspa/api/asset-descriptor)
- [Module Descriptor](/docs/1.x/sdspa/api/module-descriptor)
