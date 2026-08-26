---
title: RawNode SDSPA — Form Definitions
description: Describe SDSPA-aware form actions, variables, interception, validation, and progressive enhancement
docPath: sdspa/application-model/forms
docsSection: sdspa
tocDepth: 4
chapter: 18
group: application-model
keywords: forms, validation, submission
---

# Form Definitions

Form definitions are application-owned classes that extend the matching SDSPA Studio base class and become immutable, fingerprinted definitions through `.from()`.

## In this chapter

- The normalized form contract contains: `id`, `name`, `version`, `description`, `tags`, `enabled`, `method`, `action`, `page`, `variables`.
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
| `method` | Normalized definition field |
| `action` | Normalized definition field |
| `page` | Normalized definition field |
| `variables` | Normalized definition field |
| `steps` | Normalized definition field |
| `intercept` | Normalized definition field |
| `multipart` | Normalized definition field |
| `metadata` | Normalized definition field |
| `fingerprint` | Normalized definition field |

## Canonical example

```js
import { SdspaFormDefinition } from '#sdspa/studio/index.js';

export default class ExampleForm extends SdspaFormDefinition {
  static id = 'example-form';
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Form Definitions describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Asset Definitions](/docs/1.x/sdspa/application-model/assets)
- [Browser Module Definitions](/docs/1.x/sdspa/application-model/modules)
- [Integration Definitions](/docs/1.x/sdspa/application-model/integrations)
- [SDSPA Routing Models](/docs/1.x/sdspa/routing/models)

## Source authority

- `src/sdspa/studio/contracts/SdspaFormDefinition.js`
- `src/sdspa/studio/registry/SdspaDefinitionRegistry.js`
