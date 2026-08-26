---
title: "Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics"
description: "Learn Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics within the RawNode Universal View documentation, including lifecycle, security, and production behavior."
section: view
docsSection: view
pageId: view-universal-integrations-production
chapter: 110
book: universal-view
group: universal
status: advanced
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/universal/integrations-production
morph: true
preserveScroll: true
titleStrategy: server
audiences: [universal, application, platform]
tags: [rawnode view, rnv, universal, rawnode universal view, universal view, hydration, public state, islands]
sourceFile: resources/views/docs/view/universal/integrations-production.md
---

# Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics

Learn Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics within the RawNode Universal View documentation, including lifecycle, security, and production behavior.

RawNode Universal View is a split runtime. The server renders HTML and an explicit descriptor; the browser receives only selected public state and authorized capabilities, then hydrates marker-owned regions, islands, and companions inside a disposable HydrationScope.

> **Advanced contract.** This page is part of the RawNode Universal View book. Read the linked prerequisites and ownership notes before treating an isolated snippet as a complete deployment design.

## Why this matters

Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **RawNode Universal View** and belongs to **RawNode Universal View**. Its stable URL is `/docs/1.x/view/universal/integrations-production`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics is represented in the canonical RawNode View documentation catalogue and current source contracts.
- Its behavior must be understood together with the owning runtime, security profile, and lifecycle.
- Production usage is verified through source-backed tests and release evidence.

Realtime, Live, SDSPA, Editor, Auth, Production, Testing, and Diagnostics is represented in the canonical RawNode View documentation catalogue and current source contracts. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

Its behavior must be understood together with the owning runtime, security profile, and lifecycle. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

Production usage is verified through source-backed tests and release evidence. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical rawnode universal view surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```rnv
@capabilities('reactivity', 'directives')
@publicState('count')

<button @click="count++">
  Count: {{ count }}
</button>
```

```js
return res.renderUniversal('examples.counter', { count: 0 }, {
  hydrate: true,
});
```

## How the runtime handles it

When `docs.view.universal.integrations-production` is requested, RawNode resolves the logical source `resources/views/docs/view/universal/integrations-production.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

For an SDSPA navigation, the initial deep link still renders a complete accessible HTML document. Later navigations are fetched and validated by SDSPA, committed into the declared page target, and followed by page-module or Universal View activation. View remains the renderer; SDSPA remains the navigation owner.

## Production guidance

Require a verified Universal manifest, explicit public-state DTOs, static module declarations, protocol/build identity checks, bounded props, disposal on SDSPA leave, and one physical realtime connection owner.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Only allowlisted public state crosses the boundary. Module specifiers require policy and manifest authorization, and hydration must not mutate Live- or Editor-owned roots.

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

- `src/view/universal/index.js`
- `src/view/universal/UniversalViewManager.js`
- `resources/assets/js/view/universal/index.js`
- `resources/assets/js/view/universal/runtime/UniversalViewRuntime.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [Resources, Cache, Persistence, Cross-Tab, Offline, Store, Model, and MVC](/docs/1.x/view/universal/data-runtime)
- [View Studio Overview and Definition Model](/docs/1.x/view/studio)
