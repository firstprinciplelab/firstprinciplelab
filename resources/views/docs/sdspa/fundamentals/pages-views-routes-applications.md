---
title: RawNode SDSPA — Pages vs Views vs Routes vs Applications
description: Separate the responsibilities of route activation, page definitions, source views, layouts, and applications
docPath: sdspa/fundamentals/pages-views-routes-applications
docsSection: sdspa
tocDepth: 4
chapter: 10
group: fundamentals
keywords: pages, views, routes, applications
---

# Pages vs Views vs Routes vs Applications

The four terms name different responsibilities: a route activates a URL, a page describes the destination, a view renders content, and an application groups related pages and shared contracts.

## In this chapter

- Route: HTTP registration and middleware boundary.
- Page: identity, path, view, format, layout, data, modules, assets, regions, and navigation policies.
- View: RNV or Markdown source resolved by RawNode View.
- Application: composition boundary for pages, layouts, regions, modules, integrations, middleware, and security.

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

```js
import AccountSettings from '#app/Sdspa/Pages/AccountSettings.js';
import { registerSdspaPage } from '#sdspa/studio/index.js';

export default function registerAccountSettingsSdspaRoute(router) {
  return registerSdspaPage(router, AccountSettings);
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Pages vs Views vs Routes vs Applications describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Ownership Model and Runtime Boundaries](/docs/1.x/sdspa/fundamentals/ownership)
- [Initial Request vs SDSPA Navigation](/docs/1.x/sdspa/fundamentals/requests-and-navigation)
- [Layouts, Targets, and Shell Compatibility](/docs/1.x/sdspa/fundamentals/layouts-and-targets)
- [Page Definitions, Data, and Variables](/docs/1.x/sdspa/application-model/pages)

## Source authority

- `src/routes/http/Router.js`
- `src/sdspa/studio/contracts/SdspaPageDefinition.js`
- `src/sdspa/studio/contracts/SdspaApplicationDefinition.js`
- `src/sdspa/server/SdspaViewAdapter.js`
