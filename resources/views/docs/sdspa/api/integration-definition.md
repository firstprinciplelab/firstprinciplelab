---
title: RawNode SDSPA API Reference — SdspaIntegrationDefinition
description: Integration definition fields and hooks.
docPath: sdspa/api/integration-definition
docsSection: sdspa-api
tocDepth: 4
group: definitions
keywords: api, sdspaintegrationdefinition
---

# SdspaIntegrationDefinition

This reference documents the current source contract for **SdspaIntegrationDefinition**.

## `IntegrationDefinition` fields
| Field | Contract |
| --- | --- |
| `id` | Normalized, immutable value in the current source |
| `name` | Normalized, immutable value in the current source |
| `version` | Normalized, immutable value in the current source |
| `description` | Normalized, immutable value in the current source |
| `tags` | Normalized, immutable value in the current source |
| `enabled` | Normalized, immutable value in the current source |
| `runtime` | Normalized, immutable value in the current source |
| `owner` | Normalized, immutable value in the current source |
| `module` | Normalized, immutable value in the current source |
| `dependencies` | Normalized, immutable value in the current source |
| `activate` | Normalized, immutable value in the current source |
| `deactivate` | Normalized, immutable value in the current source |
| `required` | Normalized, immutable value in the current source |
| `metadata` | Normalized, immutable value in the current source |
| `fingerprint` | Normalized, immutable value in the current source |

Normalize with `SdspaIntegrationDefinition.from(value)`. The normalized instance is immutable and includes a deterministic fingerprint.

```js
import { SdspaIntegrationDefinition } from '#sdspa/studio/index.js';

const definition = SdspaIntegrationDefinition.from(MyIntegration);
console.log(definition.toJSON());
```

## Source authority

- `src/sdspa/` canonical server source
- `resources/assets/js/sdspa/` canonical browser source
- `src/routes/http/Router.js` and `Response.js` where relevant

## Related documentation

- [SdspaModuleDefinition](/docs/1.x/sdspa/api/module-definition)
- [SdspaFormDefinition](/docs/1.x/sdspa/api/form-definition)
- [SdspaPageDescriptor](/docs/1.x/sdspa/api/page-descriptor)
- [Asset Descriptor](/docs/1.x/sdspa/api/asset-descriptor)
