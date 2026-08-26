---
title: RawNode SDSPA API Reference — Module Descriptor
description: Runtime module descriptor fields.
docPath: sdspa/api/module-descriptor
docsSection: sdspa-api
tocDepth: 4
group: descriptors
keywords: api, module descriptor
---

# Module Descriptor

This reference documents the current source contract for **Module Descriptor**.

## Fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `specifier` | Normalized, immutable value in the current source |
| `dependencies` | Normalized, immutable value in the current source |
| `scope` | Normalized, immutable value in the current source |
| `required` | Normalized, immutable value in the current source |
| `mount` | Normalized, immutable value in the current source |
| `unmount` | Normalized, immutable value in the current source |
| `activate` | Normalized, immutable value in the current source |
| `deactivate` | Normalized, immutable value in the current source |
| `props` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `timeoutMs` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

The specifier must be browser-importable and pass the configured prefix/security policy.

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaPageDescriptor](/docs/1.x/sdspa/api/page-descriptor)
- [Asset Descriptor](/docs/1.x/sdspa/api/asset-descriptor)
- [Configuration Reference](/docs/1.x/sdspa/api/configuration)
- [Environment Variables](/docs/1.x/sdspa/api/environment)
