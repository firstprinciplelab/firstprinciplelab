---
title: RawNode SDSPA API Reference — SdspaAssetDefinition
description: Asset definition fields and lifecycle.
docPath: sdspa/api/asset-definition
docsSection: sdspa-api
tocDepth: 4
group: definitions
keywords: api, sdspaassetdefinition
---

# SdspaAssetDefinition

This reference documents the current source contract for **SdspaAssetDefinition**.

## `AssetDefinition` fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `name` | Normalized, immutable value in the current source |
| `version` | Normalized, immutable value in the current source |
| `description` | Normalized, immutable value in the current source |
| `tags` | Normalized, immutable value in the current source |
| `enabled` | Normalized, immutable value in the current source |
| `type` | Normalized, immutable value in the current source |
| `url` | Normalized, immutable value in the current source |
| `scope` | Normalized, immutable value in the current source |
| `owner` | Normalized, immutable value in the current source |
| `dependencies` | Normalized, immutable value in the current source |
| `required` | Normalized, immutable value in the current source |
| `integrity` | Normalized, immutable value in the current source |
| `crossorigin` | Normalized, immutable value in the current source |
| `referrerPolicy` | Normalized, immutable value in the current source |
| `media` | Normalized, immutable value in the current source |
| `priority` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Normalize with `SdspaAssetDefinition.from(value)`. The normalized instance is immutable and includes a deterministic fingerprint.

```js
import { SdspaAssetDefinition } from '#sdspa/studio/index.js';

const definition = SdspaAssetDefinition.from(MyAsset);
console.log(definition.toJSON());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaLayoutDefinition](/docs/1.x/sdspa/api/layout-definition)
- [SdspaRegionDefinition](/docs/1.x/sdspa/api/region-definition)
- [SdspaModuleDefinition](/docs/1.x/sdspa/api/module-definition)
- [SdspaFormDefinition](/docs/1.x/sdspa/api/form-definition)
