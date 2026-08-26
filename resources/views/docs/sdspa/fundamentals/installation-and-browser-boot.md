---
title: RawNode SDSPA — Installation, Enabling, and Browser Boot
description: Enable the server module, publish browser configuration, and boot the singleton client safely
docPath: sdspa/fundamentals/installation-and-browser-boot
docsSection: sdspa
tocDepth: 4
chapter: 4
group: fundamentals
keywords: installation, enable, browser boot
---

# Installation, Enabling, and Browser Boot

A working installation has two independent halves: the server service provider and the browser entrypoint. The server can render SDSPA descriptors without opening another listener, and the browser can boot exactly one client.

## In this chapter

- Register the canonical `SdspaServiceProvider`; the Foundation file is a compatibility re-export.
- Load `/assets/js/rawnode-sdspa.js` after the import map.
- The entrypoint reads `__RAWNODE_SDSPA_CONFIG__` from `__RAWNODE_SDSPA_CONFIG__` script content when necessary and delegates to `bootSdspa()`.
- Auto-start occurs when the document marks SDSPA, includes the initial-page payload, or marks the current script as the runtime.

## Canonical example

```html
<html data-rn-sdspa data-rn-sdspa-target="#app" data-rn-sdspa-layout-target="#rn-layout">
  <head>
    <script id="__RAWNODE_SDSPA_CONFIG__" type="application/json">
      {"client":{"autoStart":true}}
    </script>
    <script type="module" src="/assets/js/rawnode-sdspa.js"></script>
  </head>
</html>
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Installation, Enabling, and Browser Boot describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Quick Start — Your First SDSPA Page](/docs/1.x/sdspa/quick-start)
- [Overview — Architecture and Capability Map](/docs/1.x/sdspa/overview)
- [What SDSPA Is](/docs/1.x/sdspa/fundamentals/what-is-sdspa)
- [Why Server-Driven SPA?](/docs/1.x/sdspa/fundamentals/why-server-driven-spa)

## Source authority

- `src/sdspa/integrations/SdspaServiceProvider.js`
- `resources/assets/js/rawnode-sdspa.js`
- `resources/assets/js/sdspa/index.js`
- `config/sdspa.js`
