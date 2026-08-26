---
title: "Execution Budgets, Cancellation, and Bounded Rendering"
description: "Learn Execution Budgets, Cancellation, and Bounded Rendering within the Runtime documentation, including lifecycle, security, and production behavior."
section: view
docsSection: view
pageId: view-runtime-budgets-cancellation
chapter: 78
book: runtime-foundation
group: runtime
status: advanced
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/runtime/budgets-cancellation
morph: true
preserveScroll: true
titleStrategy: server
audiences: [extension, operator, platform, security]
tags: [rawnode view, rnv, runtime, render context, lifecycle, budget, execution, budgets]
sourceFile: resources/views/docs/view/runtime/budgets-cancellation.md
---

# Execution Budgets, Cancellation, and Bounded Rendering

Learn Execution Budgets, Cancellation, and Bounded Rendering within the Runtime documentation, including lifecycle, security, and production behavior.

The runtime owns one bounded render execution. RenderContext carries sections, stacks, component and include ownership, request metadata, security context, budgets, and diagnostics; ViewRuntime owns longer-lived registries, caches, manifests, watchers, and disposal.

> **Advanced contract.** This page is part of the Runtime & Production Foundations book. Read the linked prerequisites and ownership notes before treating an isolated snippet as a complete deployment design.

## Why this matters

Execution Budgets, Cancellation, and Bounded Rendering affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Runtime & Production Foundations** and belongs to **Runtime**. Its stable URL is `/docs/1.x/view/runtime/budgets-cancellation`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- Execution Budgets, Cancellation, and Bounded Rendering is represented in the canonical RawNode View documentation catalogue and current source contracts.
- Its behavior must be understood together with the owning runtime, security profile, and lifecycle.
- Production usage is verified through source-backed tests and release evidence.

Execution Budgets, Cancellation, and Bounded Rendering is represented in the canonical RawNode View documentation catalogue and current source contracts. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

Its behavior must be understood together with the owning runtime, security profile, and lifecycle. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

Production usage is verified through source-backed tests and release evidence. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical runtime surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```js
const html = await view.render('reports.show', data, {
  signal: req.signal,
  deadlineMs: 8_000,
  limits: {
    maxOutputBytes: 4 * 1024 * 1024,
    maxIterations: 100_000,
  },
});
```

## How the runtime handles it

When `docs.view.runtime.budgets-cancellation` is requested, RawNode resolves the logical source `resources/views/docs/view/runtime/budgets-cancellation.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Use deadlines, AbortSignals, output and iteration budgets, deterministic disposal, bounded metrics cardinality, and health checks. Watchers and mutable registries belong only in development or controlled operations.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Propagate cancellation, isolate request state, dispose listeners and observers, and never store request-specific nonces or users on singleton runtime objects.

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

- `src/view/runtime/ViewRuntime.js`
- `src/view/runtime/ViewExecutionBudget.js`
- `src/view/index.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [Runtime Lifecycle, Ownership, and Disposal](/docs/1.x/view/runtime/lifecycle-ownership)
- [The RawNode View Security Model](/docs/1.x/view/security)
