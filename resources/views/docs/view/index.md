---
title: "RawNode View Overview"
description: "Learn RawNode View Overview within the Start Here documentation, including lifecycle, security, and production behavior."
section: view
docsSection: view
pageId: view-index
chapter: 1
book: start-rendering
group: start
status: stable
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view
morph: true
preserveScroll: true
titleStrategy: server
audiences: [application]
tags: [rawnode view, rnv, start, start here, getting started, overview, installation, rawnode]
sourceFile: resources/views/docs/view/index.md
---

# RawNode View Overview

Learn RawNode View Overview within the Start Here documentation, including lifecycle, security, and production behavior.

This page establishes the developer-facing mental model for RawNode View. The platform stays server-first: templates and Markdown are resolved and rendered by RawNode View, HTTP delivery belongs to RawNode Routes, browser navigation belongs to SDSPA, and optional browser behavior is activated through Universal View rather than by putting browser globals into server rendering.

## Why this matters

RawNode View Overview affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Start Here & Rendering** and belongs to **Start Here**. Its stable URL is `/docs/1.x/view`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- RawNode View is both an ordinary server rendering engine and the server half of RawNode Universal View.
- The core public surface includes rendering, Markdown, docs resolution, helpers, composers, creators, resolution variants, manifests, metrics, streaming, health, diagnostics, and deterministic close.
- View Studio is optional operational metadata; an `.rnv` or `.md` source remains sufficient for ordinary runtime rendering.

RawNode View is both an ordinary server rendering engine and the server half of RawNode Universal View. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

The core public surface includes rendering, Markdown, docs resolution, helpers, composers, creators, resolution variants, manifests, metrics, streaming, health, diagnostics, and deterministic close. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

View Studio is optional operational metadata; an `.rnv` or `.md` source remains sufficient for ordinary runtime rendering. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical start here surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```rnv
<h1>{{ title }}</h1>

<p>{{ message }}</p>
```

```js
export default class WelcomeController {
  async show(req, res) {
    return res.render('welcome', {
      title: 'RawNode View',
      message: 'Server-rendered with RNV.',
    });
  }
}
```

## How the runtime handles it

When `docs.view.index` is requested, RawNode resolves the logical source `resources/views/docs/view/index.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Keep the first example intentionally small, but use the same APIs that production controllers use. Avoid teaching a shortcut that bypasses request-scoped data or creates a second response adapter.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Use escaped output by default and keep the first public-state example free of credentials or model internals.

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

- `src/view/index.js`
- `src/foundation/providers/ViewServiceProvider.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [Quick Start: Render Your First View](/docs/1.x/view/start/quick-start)
