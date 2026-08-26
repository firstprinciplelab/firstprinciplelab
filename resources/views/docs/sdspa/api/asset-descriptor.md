---
title: RawNode SDSPA API Reference — Asset Descriptor
description: Runtime asset descriptor fields.
docPath: sdspa/api/asset-descriptor
docsSection: sdspa-api
tocDepth: 4
group: descriptors
keywords: api, asset descriptor
---

# Asset Descriptor

This reference documents the current source contract for **Asset Descriptor**.

## Fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `type` | Normalized, immutable value in the current source |
| `url` | Normalized, immutable value in the current source |
| `content` | Normalized, immutable value in the current source |
| `dependencies` | Normalized, immutable value in the current source |
| `scope` | Normalized, immutable value in the current source |
| `lifetime` | Normalized, immutable value in the current source |
| `owner` | Normalized, immutable value in the current source |
| `phase` | Normalized, immutable value in the current source |
| `required` | Normalized, immutable value in the current source |
| `critical` | Normalized, immutable value in the current source |
| `blocking` | Normalized, immutable value in the current source |
| `preload` | Normalized, immutable value in the current source |
| `unload` | Normalized, immutable value in the current source |
| `priority` | Normalized, immutable value in the current source |
| `integrity` | Normalized, immutable value in the current source |
| `nonce` | Normalized, immutable value in the current source |
| `crossorigin` | Normalized, immutable value in the current source |
| `referrerpolicy` | Normalized, immutable value in the current source |
| `media` | Normalized, immutable value in the current source |
| `as` | Normalized, immutable value in the current source |
| `fetchpriority` | Normalized, immutable value in the current source |
| `timeoutMs` | Normalized, immutable value in the current source |
| `retries` | Normalized, immutable value in the current source |
| `attributes` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Use `scope` and `owner` to make retention and release deterministic.

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaIntegrationDefinition](/docs/1.x/sdspa/api/integration-definition)
- [SdspaPageDescriptor](/docs/1.x/sdspa/api/page-descriptor)
- [Module Descriptor](/docs/1.x/sdspa/api/module-descriptor)
- [Configuration Reference](/docs/1.x/sdspa/api/configuration)
