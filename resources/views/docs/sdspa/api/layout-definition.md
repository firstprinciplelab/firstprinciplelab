---
title: RawNode SDSPA API Reference — SdspaLayoutDefinition
description: Layout definition fields and normalization.
docPath: sdspa/api/layout-definition
docsSection: sdspa-api
tocDepth: 4
group: definitions
keywords: api, sdspalayoutdefinition
---

# SdspaLayoutDefinition

This reference documents the current source contract for **SdspaLayoutDefinition**.

## `LayoutDefinition` fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `name` | Normalized, immutable value in the current source |
| `version` | Normalized, immutable value in the current source |
| `description` | Normalized, immutable value in the current source |
| `tags` | Normalized, immutable value in the current source |
| `enabled` | Normalized, immutable value in the current source |
| `view` | Normalized, immutable value in the current source |
| `target` | Normalized, immutable value in the current source |
| `pageTarget` | Normalized, immutable value in the current source |
| `compatibilityKey` | Normalized, immutable value in the current source |
| `assets` | Normalized, immutable value in the current source |
| `modules` | Normalized, immutable value in the current source |
| `regions` | Normalized, immutable value in the current source |
| `security` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Normalize with `SdspaLayoutDefinition.from(value)`. The normalized instance is immutable and includes a deterministic fingerprint.

```js
import { SdspaLayoutDefinition } from '#sdspa/studio/index.js';

const definition = SdspaLayoutDefinition.from(MyLayout);
console.log(definition.toJSON());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaApplicationDefinition](/docs/1.x/sdspa/api/application-definition)
- [SdspaPageDefinition](/docs/1.x/sdspa/api/page-definition)
- [SdspaRegionDefinition](/docs/1.x/sdspa/api/region-definition)
- [SdspaAssetDefinition](/docs/1.x/sdspa/api/asset-definition)
