---
title: RawNode SDSPA — Page Definitions, Data, and Variables
description: Define page identity, routes, data providers, variables, policies, and destination behavior
docPath: sdspa/application-model/pages
docsSection: sdspa
tocDepth: 4
chapter: 12
group: application-model
keywords: page definition, data, variables
---

# Page Definitions, Data, and Variables

Page definitions are application-owned classes that extend the matching SDSPA Studio base class and become immutable, fingerprinted definitions through `.from()`.

## In this chapter

- The normalized page contract contains: `id`, `name`, `version`, `description`, `tags`, `enabled`, `path`, `methods`, `view`, `format`.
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
| `path` | Normalized definition field |
| `methods` | Normalized definition field |
| `view` | Normalized definition field |
| `format` | Normalized definition field |
| `layout` | Normalized definition field |
| `target` | Normalized definition field |
| `layoutTarget` | Normalized definition field |
| `middleware` | Normalized definition field |
| `assets` | Normalized definition field |
| `modules` | Normalized definition field |
| `regions` | Normalized definition field |
| `variables` | Normalized definition field |
| `cache` | Normalized definition field |
| `prefetch` | Normalized definition field |
| `hydration` | Normalized definition field |
| `transition` | Normalized definition field |
| `focus` | Normalized definition field |
| `scroll` | Normalized definition field |
| `security` | Normalized definition field |
| `morph` | Normalized definition field |
| `preserveScroll` | Normalized definition field |
| `titleStrategy` | Normalized definition field |
| `shellMode` | Normalized definition field |
| `data` | Normalized definition field |
| `title` | Normalized definition field |
| `head` | Normalized definition field |
| `metadata` | Normalized definition field |
| `fingerprint` | Normalized definition field |

## Canonical example

```js
import { SdspaPageDefinition } from '#sdspa/studio/index.js';

export default class AccountSettings extends SdspaPageDefinition {
  static id = 'account-settings';
  static path = '/account-settings';
  static view = 'sdspa.pages.account-settings';
  static format = 'markdown';
  static layout = 'layouts.sdspa.app';

  static async data({ request, params, signal }) {
    signal?.throwIfAborted?.();
    return {
      title: 'Account Settings',
      params,
      requestId: request?.id || request?.requestId || null,
    };
  }

  static title({ data }) {
    return data?.title || 'Account Settings';
  }
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Page Definitions, Data, and Variables describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Pages vs Views vs Routes vs Applications](/docs/1.x/sdspa/fundamentals/pages-views-routes-applications)
- [Layouts, Targets, and Shell Compatibility](/docs/1.x/sdspa/fundamentals/layouts-and-targets)
- [Application Definitions](/docs/1.x/sdspa/application-model/applications)
- [Layout Definitions](/docs/1.x/sdspa/application-model/layouts)

## Source authority

- `src/sdspa/studio/contracts/SdspaPageDefinition.js`
- `src/sdspa/studio/registry/SdspaDefinitionRegistry.js`
