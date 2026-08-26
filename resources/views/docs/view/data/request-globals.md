---
title: "Request-Scoped Data, Auth, Access, Session, and Framework Globals"
description: "Learn Request-Scoped Data, Auth, Access, Session, and Framework Globals within the View Data & Globals documentation, including lifecycle, security, and production behavior."
section: view
docsSection: view
pageId: view-data-request-globals
chapter: 42
book: components-data
group: data
status: stable
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/data/request-globals
morph: true
preserveScroll: true
titleStrategy: server
audiences: [application]
tags: [rawnode view, rnv, data, view data & globals, helpers, globals, composers, request-scoped]
sourceFile: resources/views/docs/view/data/request-globals.md
---

# Request-Scoped Data, Auth, Access, Session, and Framework Globals

Learn Request-Scoped Data, Auth, Access, Session, and Framework Globals within the View Data & Globals documentation, including lifecycle, security, and production behavior.

View data is an explicit contract. The runtime combines application data with helpers, shared values, composers, creators, request-scoped Auth and Access state, session errors, old input, and reserved runtime services. Enterprise profiles use safe data bags and budgets to keep that merge bounded and resistant to prototype pollution.

## Why this matters

Request-Scoped Data, Auth, Access, Session, and Framework Globals affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Components & View Data** and belongs to **View Data & Globals**. Its stable URL is `/docs/1.x/view/data/request-globals`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- HTTP rendering can supply `$user`, `$auth`, `$access`, session errors, old input, `route()`, `asset()`, `config()`, CSRF, and method-field helpers.
- Standalone rendering does not invent request state; callers must supply or bind it explicitly.
- The current Auth bridge resolves one request-scoped identity and exposes a safe View projection.

HTTP rendering can supply `$user`, `$auth`, `$access`, session errors, old input, `route()`, `asset()`, `config()`, CSRF, and method-field helpers. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

Standalone rendering does not invent request state; callers must supply or bind it explicitly. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

The current Auth bridge resolves one request-scoped identity and exposes a safe View projection. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical view data & globals surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```rnv
@auth
  <p>Welcome, {{ $user.name }}</p>
@endauth

@can('reports.view', report)
  <a href="/reports/{{ report.id }}">Open report</a>
@endcan
```

## How the runtime handles it

When `docs.view.data.request-globals` is requested, RawNode resolves the logical source `resources/views/docs/view/data/request-globals.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Expose only request-appropriate data, protect reserved helpers, redact secret-like fields, and never serialize complete request, session, guard, or RawMongo model objects into browser state.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Reject `__proto__`, `prototype`, and `constructor`; avoid evaluating getters from untrusted objects; and separate server render data from public browser state.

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
- `src/view/runtime/ViewDataBag.js`
- `src/view/integrations/AuthAccessViewBridge.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [Shared Data, Composers, and Creators](/docs/1.x/view/data/shared-data-composers-creators)
- [Variable Contracts, Required Data, Types, and Sensitive Values](/docs/1.x/view/data/contracts-sensitive-values)
