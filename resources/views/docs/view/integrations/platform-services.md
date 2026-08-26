---
title: "Cache, Events, Security, Auth, Access, Filesystem, and Code Highlighter Integration"
description: "Integrate Cache, Events, Security, Auth, Access, Filesystem, and Code Highlighter Integration while preserving RawNode runtime ownership boundaries."
section: view
docsSection: view
pageId: view-integrations-platform-services
chapter: 135
book: production-integrations
group: integrations
status: advanced
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/integrations/platform-services
morph: true
preserveScroll: true
titleStrategy: server
audiences: [application, platform, extension]
tags: [rawnode view, rnv, integrations, integration, routes, reactive, sdspa, live]
sourceFile: resources/views/docs/view/integrations/platform-services.md
---

# Cache, Events, Security, Auth, Access, Filesystem, and Code Highlighter Integration

Integrate Cache, Events, Security, Auth, Access, Filesystem, and Code Highlighter Integration while preserving RawNode runtime ownership boundaries.

RawNode integrations preserve ownership. View renders presentation; Routes owns HTTP; Reactive owns local browser state; SDSPA owns broad navigation; Live owns server-authoritative components; Editor owns editor state and canvas; Auth and Access own identity and authorization; other modules expose services rather than being reimplemented by View.

> **Advanced contract.** This page is part of the Production & Integrations book. Read the linked prerequisites and ownership notes before treating an isolated snippet as a complete deployment design.

## Why this matters

Cache, Events, Security, Auth, Access, Filesystem, and Code Highlighter Integration affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Production & Integrations** and belongs to **Integrations**. Its stable URL is `/docs/1.x/view/integrations/platform-services`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- Cache layers have different invalidation and lifetime semantics.
- In-flight work is deduplicated where supported.
- Snapshots expose bounded operational statistics rather than cached private content.

Cache layers have different invalidation and lifetime semantics. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

In-flight work is deduplicated where supported. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

Snapshots expose bounded operational statistics rather than cached private content. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical integrations surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```js
// Integrations attach to the existing owner.
const runtime = capabilities.sdspa || capabilities.live || capabilities.editor;
scope.own(() => runtime?.dispose?.());
```

## How the runtime handles it

When `docs.view.integrations.platform-services` is requested, RawNode resolves the logical source `resources/views/docs/view/integrations/platform-services.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

For an SDSPA navigation, the initial deep link still renders a complete accessible HTML document. Later navigations are fetched and validated by SDSPA, committed into the declared page target, and followed by page-module or Universal View activation. View remains the renderer; SDSPA remains the navigation owner.

## Production guidance

Define one owner for every mutable resource. Avoid duplicate routers, caches, WebSockets, hydration runtimes, morph engines, or editor controllers; integration adapters should attach and dispose rather than construct competing systems.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Apply Auth and Access before sensitive rendering; preserve session and CSRF semantics; never trust browser validation or realtime messages as authoritative mutations.

Do not solve a policy failure by bypassing escaping, widening roots, disabling integrity, serializing more state, or creating another runtime. Correct the owning contract: construct a trusted value, register an allowed root, publish the missing artifact, reduce public state, or attach to the existing lifecycle owner.

## Failure modes and diagnosis

- A logical view name resolves to the wrong or missing source because namespace, tenant, theme, locale, or base precedence is misunderstood.
- A request-aware API is replaced by a lower-level engine call, so Auth, Session, cancellation, CSP, or SDSPA metadata is missing.
- A production artifact, browser module, or manifest build ID does not match the running server.
- A callback, include, component, iteration, Markdown source, output, or public-state envelope exceeds its configured budget.

Start diagnosis with the most specific available command, then inspect `RawViewError` details, the active profile, manifest status, cache identity, and request or SDSPA trace. In production, prefer a clear failure and rollback over an unverified lazy fallback.

## Verification checklist

- [ ] The example compiles or executes against the current source.
- [ ] Direct HTTP loading and SDSPA navigation produce equivalent page meaning.
- [ ] No sensitive server data appears in HTML, public state, diagnostics, or cache keys.
- [ ] Abort, timeout, error, and disposal paths are covered by tests.
- [ ] The relevant View, Universal, or Studio manifest verifies before release.
- [ ] The page remains keyboard accessible and preserves focus semantics after navigation.

## Source contracts

This page is grounded in the following current source areas:

- `src/foundation/providers/ViewServiceProvider.js`
- `src/routes/http/Response.js`
- `src/view/adapters/express.js`
- `src/view/adapters/fastify.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [RawNode Editor Integration](/docs/1.x/view/integrations/editor)
- [Express and Fastify Adapters](/docs/1.x/view/integrations/express-fastify)
