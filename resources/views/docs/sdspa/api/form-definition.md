---
title: RawNode SDSPA API Reference — SdspaFormDefinition
description: Form definition fields and variables.
docPath: sdspa/api/form-definition
docsSection: sdspa-api
tocDepth: 4
group: definitions
keywords: api, sdspaformdefinition
---

# SdspaFormDefinition

This reference documents the current source contract for **SdspaFormDefinition**.

## `FormDefinition` fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `name` | Normalized, immutable value in the current source |
| `version` | Normalized, immutable value in the current source |
| `description` | Normalized, immutable value in the current source |
| `tags` | Normalized, immutable value in the current source |
| `enabled` | Normalized, immutable value in the current source |
| `method` | Normalized, immutable value in the current source |
| `action` | Normalized, immutable value in the current source |
| `page` | Normalized, immutable value in the current source |
| `variables` | Normalized, immutable value in the current source |
| `steps` | Normalized, immutable value in the current source |
| `intercept` | Normalized, immutable value in the current source |
| `multipart` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Normalize with `SdspaFormDefinition.from(value)`. The normalized instance is immutable and includes a deterministic fingerprint.

```js
import { SdspaFormDefinition } from '#sdspa/studio/index.js';

const definition = SdspaFormDefinition.from(MyForm);
console.log(definition.toJSON());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaAssetDefinition](/docs/1.x/sdspa/api/asset-definition)
- [SdspaModuleDefinition](/docs/1.x/sdspa/api/module-definition)
- [SdspaIntegrationDefinition](/docs/1.x/sdspa/api/integration-definition)
- [SdspaPageDescriptor](/docs/1.x/sdspa/api/page-descriptor)
