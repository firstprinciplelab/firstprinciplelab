---
title: RawNode SDSPA — Region Definitions
description: Model independently transactional DOM regions, mutation modes, persistence, and ownership
docPath: sdspa/application-model/regions
docsSection: sdspa
tocDepth: 4
chapter: 15
group: application-model
keywords: regions, dom region, morph
---

# Region Definitions

Region definitions are application-owned classes that extend the matching SDSPA Studio base class and become immutable, fingerprinted definitions through `.from()`.

## In this chapter

- The normalized region contract contains: `id`, `name`, `version`, `description`, `tags`, `enabled`, `selector`, `mode`, `required`, `morph`.
- Static class values are read through the definition normalizer; application code may import, extend, compose, and test the concrete class directly.
- Studio discovery uses the conventional `app/Sdspa/*` directories, but ordinary JavaScript imports remain equally valid.
- Definitions describe intent; the runtime compiles them into page descriptors, asset/module descriptors, routes, and browser lifecycle work.

## Definition surface

| Field | Purpose |
| --- | --- |
| `id` | Normalized definition field |
| `name` | Normalized definition field |
| `version` | Normalized definition field |
| `description` | Normalized definition field |
| `tags` | Normalized definition field |
| `enabled` | Normalized definition field |
| `selector` | Normalized definition field |
| `mode` | Normalized definition field |
| `required` | Normalized definition field |
| `morph` | Normalized definition field |
| `persistent` | Normalized definition field |
| `owner` | Normalized definition field |
| `metadata` | Normalized definition field |
| `fingerprint` | Normalized definition field |

## Canonical example

```js
import { SdspaRegionDefinition } from '#sdspa/studio/index.js';

export default class ExampleRegion extends SdspaRegionDefinition {
  static id = 'example-region';
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Region Definitions describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

## Production guidance

- Keep the server authoritative for routing, authorization, validation, status codes, redirects, and page data.
- Use one canonical browser client and avoid installing a second link/history owner.
- Declare required assets, modules, regions, and compatibility identities explicitly when they differ from inherited defaults.
- Run the relevant Studio doctor, validation, manifest, and browser acceptance checks before deployment.

## Common mistakes

- Treating a page as HTML only and omitting required assets, modules, head state, or region changes.
- Using different target or layout identities for direct requests and intercepted navigation.
- Copying internal descriptor plumbing into every application route instead of using the supported authoring surface.
- Assuming browser state can replace server authorization or tenant resolution.

## Related documentation

- [Application Definitions](/docs/1.x/sdspa/application-model/applications)
- [Layout Definitions](/docs/1.x/sdspa/application-model/layouts)
- [Asset Definitions](/docs/1.x/sdspa/application-model/assets)
- [Browser Module Definitions](/docs/1.x/sdspa/application-model/modules)

## Source authority

- `src/sdspa/studio/contracts/SdspaRegionDefinition.js`
- `src/sdspa/studio/registry/SdspaDefinitionRegistry.js`
