---
title: RawNode SDSPA API Reference — SdspaRegionDefinition
description: Region definition fields and modes.
docPath: sdspa/api/region-definition
docsSection: sdspa-api
tocDepth: 4
group: definitions
keywords: api, sdsparegiondefinition
---

# SdspaRegionDefinition

This reference documents the current source contract for **SdspaRegionDefinition**.

## `RegionDefinition` fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `name` | Normalized, immutable value in the current source |
| `version` | Normalized, immutable value in the current source |
| `description` | Normalized, immutable value in the current source |
| `tags` | Normalized, immutable value in the current source |
| `enabled` | Normalized, immutable value in the current source |
| `selector` | Normalized, immutable value in the current source |
| `mode` | Normalized, immutable value in the current source |
| `required` | Normalized, immutable value in the current source |
| `morph` | Normalized, immutable value in the current source |
| `persistent` | Normalized, immutable value in the current source |
| `owner` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Normalize with `SdspaRegionDefinition.from(value)`. The normalized instance is immutable and includes a deterministic fingerprint.

```js
import { SdspaRegionDefinition } from '#sdspa/studio/index.js';

const definition = SdspaRegionDefinition.from(MyRegion);
console.log(definition.toJSON());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaPageDefinition](/docs/1.x/sdspa/api/page-definition)
- [SdspaLayoutDefinition](/docs/1.x/sdspa/api/layout-definition)
- [SdspaAssetDefinition](/docs/1.x/sdspa/api/asset-definition)
- [SdspaModuleDefinition](/docs/1.x/sdspa/api/module-definition)
