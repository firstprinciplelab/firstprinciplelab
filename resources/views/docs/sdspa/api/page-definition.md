---
title: RawNode SDSPA API Reference — SdspaPageDefinition
description: Page definition fields and resolver methods.
docPath: sdspa/api/page-definition
docsSection: sdspa-api
tocDepth: 4
group: definitions
keywords: api, sdspapagedefinition
---

# SdspaPageDefinition

This reference documents the current source contract for **SdspaPageDefinition**.

## `PageDefinition` fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `name` | Normalized, immutable value in the current source |
| `version` | Normalized, immutable value in the current source |
| `description` | Normalized, immutable value in the current source |
| `tags` | Normalized, immutable value in the current source |
| `enabled` | Normalized, immutable value in the current source |
| `path` | Normalized, immutable value in the current source |
| `methods` | Normalized, immutable value in the current source |
| `view` | Normalized, immutable value in the current source |
| `format` | Normalized, immutable value in the current source |
| `layout` | Normalized, immutable value in the current source |
| `target` | Normalized, immutable value in the current source |
| `layoutTarget` | Normalized, immutable value in the current source |
| `middleware` | Normalized, immutable value in the current source |
| `assets` | Normalized, immutable value in the current source |
| `modules` | Normalized, immutable value in the current source |
| `regions` | Normalized, immutable value in the current source |
| `variables` | Normalized, immutable value in the current source |
| `cache` | Normalized, immutable value in the current source |
| `prefetch` | Normalized, immutable value in the current source |
| `hydration` | Normalized, immutable value in the current source |
| `transition` | Normalized, immutable value in the current source |
| `focus` | Normalized, immutable value in the current source |
| `scroll` | Normalized, immutable value in the current source |
| `security` | Normalized, immutable value in the current source |
| `morph` | Normalized, immutable value in the current source |
| `preserveScroll` | Normalized, immutable value in the current source |
| `titleStrategy` | Normalized, immutable value in the current source |
| `shellMode` | Normalized, immutable value in the current source |
| `data` | Normalized, immutable value in the current source |
| `title` | Normalized, immutable value in the current source |
| `head` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Normalize with `SdspaPageDefinition.from(value)`. The normalized instance is immutable and includes a deterministic fingerprint.

```js
import { SdspaPageDefinition } from '#sdspa/studio/index.js';

const definition = SdspaPageDefinition.from(MyPage);
console.log(definition.toJSON());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Response APIs](/docs/1.x/sdspa/api/response)
- [SdspaApplicationDefinition](/docs/1.x/sdspa/api/application-definition)
- [SdspaLayoutDefinition](/docs/1.x/sdspa/api/layout-definition)
- [SdspaRegionDefinition](/docs/1.x/sdspa/api/region-definition)
