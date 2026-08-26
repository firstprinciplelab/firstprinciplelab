---
title: RawNode SDSPA API Reference — SdspaApplicationDefinition
description: Application definition fields and methods.
docPath: sdspa/api/application-definition
docsSection: sdspa-api
tocDepth: 4
group: definitions
keywords: api, sdspaapplicationdefinition
---

# SdspaApplicationDefinition

This reference documents the current source contract for **SdspaApplicationDefinition**.

## `ApplicationDefinition` fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `name` | Normalized, immutable value in the current source |
| `version` | Normalized, immutable value in the current source |
| `description` | Normalized, immutable value in the current source |
| `tags` | Normalized, immutable value in the current source |
| `enabled` | Normalized, immutable value in the current source |
| `basePath` | Normalized, immutable value in the current source |
| `preset` | Normalized, immutable value in the current source |
| `pages` | Normalized, immutable value in the current source |
| `layouts` | Normalized, immutable value in the current source |
| `regions` | Normalized, immutable value in the current source |
| `modules` | Normalized, immutable value in the current source |
| `integrations` | Normalized, immutable value in the current source |
| `middleware` | Normalized, immutable value in the current source |
| `security` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Normalize with `SdspaApplicationDefinition.from(value)`. The normalized instance is immutable and includes a deterministic fingerprint.

```js
import { SdspaApplicationDefinition } from '#sdspa/studio/index.js';

const definition = SdspaApplicationDefinition.from(MyApplication);
console.log(definition.toJSON());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [Router APIs](/docs/1.x/sdspa/api/router)
- [Response APIs](/docs/1.x/sdspa/api/response)
- [SdspaPageDefinition](/docs/1.x/sdspa/api/page-definition)
- [SdspaLayoutDefinition](/docs/1.x/sdspa/api/layout-definition)
