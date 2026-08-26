---
title: RawNode SDSPA — Head, Status, Redirect, and Error Rendering
description: Reconcile title and head state while handling status codes, redirects, validation errors, and page errors
docPath: sdspa/rendering/head-and-errors
docsSection: sdspa
tocDepth: 4
chapter: 29
group: routing-rendering
keywords: head, status, redirect, errors
---

# Head, Status, Redirect, and Error Rendering

Status, redirects, errors, title strategy, and managed head state are part of the destination descriptor and navigation transaction.

## In this chapter

- The page descriptor carries `status`, `redirect`, `errors`, `title`, `titleStrategy`, and `head`.
- HeadManager snapshots managed entries, commits destination entries, and can roll back.
- Server errors may be represented as SDSPA errors when the response contract allows it.
- Do not run executable inline scripts through head state unless the configured security policy explicitly permits them.

## Canonical example

```js
return await res.status(404).docs('errors.404', data, {
  sdspa: true,
  title: 'Page Not Found',
  target: '#app',
  layoutTarget: '#rn-docs-layout',
});
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Head, Status, Redirect, and Error Rendering describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Markdown and Documentation View Formats](/docs/1.x/sdspa/rendering/markdown)
- [Documentation Applications and Nested Documentation Contexts](/docs/1.x/sdspa/rendering/documentation)
- [Navigation State Machine](/docs/1.x/sdspa/lifecycle/navigation-state-machine)
- [Lifecycle Events](/docs/1.x/sdspa/lifecycle/events)

## Source authority

- `src/sdspa/contracts/SdspaPageDescriptor.js`
- `resources/assets/js/sdspa/dom/HeadManager.js`
- `src/sdspa/core/errors.js`
