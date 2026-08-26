---
title: RawNode SDSPA Cookbook — Studio Page Definition
description: Create and activate a Studio page definition.
docPath: sdspa/cookbook/studio-page-definition
docsSection: sdspa-cookbook
tocDepth: 4
group: first-pages
keywords: cookbook, studio page definition
---

# Studio Page Definition

Generate and activate an application-owned `SdspaPageDefinition`.

## Result

This recipe produces a working **Studio Page Definition** using the canonical server and browser runtime.

## Steps

1. Run `make:sdspa-page` with `--dry-run --diff` first.
2. Customize the generated page class.
3. Import the generated registrar from a loaded route entry.
4. Use `registerSdspaPage()` rather than duplicating descriptor plumbing.

## Implementation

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

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Minimal Markdown SDSPA Page](/docs/1.x/sdspa/cookbook/minimal-markdown-page)
- [Controller with res.docs()](/docs/1.x/sdspa/cookbook/controller-with-res-docs)
- [Persistent Application Layout](/docs/1.x/sdspa/cookbook/persistent-layout)
- [Transactional Documentation Sidebar](/docs/1.x/sdspa/cookbook/transactional-sidebar)
