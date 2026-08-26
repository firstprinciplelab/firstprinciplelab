---
title: RawNode SDSPA — Asset Definitions
description: Declare styles, scripts, preload behavior, criticality, scope, ownership, and unloading
docPath: sdspa/application-model/assets
docsSection: sdspa
tocDepth: 4
chapter: 16
group: application-model
keywords: assets, styles, scripts
---

# Asset Definitions

Asset definitions are application-owned classes that extend the matching SDSPA Studio base class and become immutable, fingerprinted definitions through `.from()`.

## In this chapter

- The normalized asset contract contains: `id`, `name`, `version`, `description`, `tags`, `enabled`, `type`, `url`, `scope`, `owner`.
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
| `type` | Normalized definition field |
| `url` | Normalized definition field |
| `scope` | Normalized definition field |
| `owner` | Normalized definition field |
| `dependencies` | Normalized definition field |
| `required` | Normalized definition field |
| `integrity` | Normalized definition field |
| `crossorigin` | Normalized definition field |
| `referrerPolicy` | Normalized definition field |
| `media` | Normalized definition field |
| `priority` | Normalized definition field |
| `metadata` | Normalized definition field |
| `fingerprint` | Normalized definition field |

## Canonical example

```js
import { SdspaAssetDefinition } from '#sdspa/studio/index.js';

export default class ExampleAsset extends SdspaAssetDefinition {
  static id = 'example-asset';
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Asset Definitions describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Layout Definitions](/docs/1.x/sdspa/application-model/layouts)
- [Region Definitions](/docs/1.x/sdspa/application-model/regions)
- [Browser Module Definitions](/docs/1.x/sdspa/application-model/modules)
- [Form Definitions](/docs/1.x/sdspa/application-model/forms)

## Source authority

- `src/sdspa/studio/contracts/SdspaAssetDefinition.js`
- `src/sdspa/studio/registry/SdspaDefinitionRegistry.js`
