---
title: RawNode SDSPA API Reference — SdspaModuleDefinition
description: Module definition fields and hooks.
docPath: sdspa/api/module-definition
docsSection: sdspa-api
tocDepth: 4
group: definitions
keywords: api, sdspamoduledefinition
---

# SdspaModuleDefinition

This reference documents the current source contract for **SdspaModuleDefinition**.

## `ModuleDefinition` fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `name` | Normalized, immutable value in the current source |
| `version` | Normalized, immutable value in the current source |
| `description` | Normalized, immutable value in the current source |
| `tags` | Normalized, immutable value in the current source |
| `enabled` | Normalized, immutable value in the current source |
| `specifier` | Normalized, immutable value in the current source |
| `mount` | Normalized, immutable value in the current source |
| `unmount` | Normalized, immutable value in the current source |
| `dependencies` | Normalized, immutable value in the current source |
| `required` | Normalized, immutable value in the current source |
| `timeoutMs` | Normalized, immutable value in the current source |
| `owner` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Normalize with `SdspaModuleDefinition.from(value)`. The normalized instance is immutable and includes a deterministic fingerprint.

```js
import { SdspaModuleDefinition } from '#sdspa/studio/index.js';

const definition = SdspaModuleDefinition.from(MyModule);
console.log(definition.toJSON());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaRegionDefinition](/docs/1.x/sdspa/api/region-definition)
- [SdspaAssetDefinition](/docs/1.x/sdspa/api/asset-definition)
- [SdspaFormDefinition](/docs/1.x/sdspa/api/form-definition)
- [SdspaIntegrationDefinition](/docs/1.x/sdspa/api/integration-definition)
