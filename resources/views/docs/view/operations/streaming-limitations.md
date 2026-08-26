---
title: "Streaming Performance and Current Progressive-Rendering Limitations"
description: "Learn Streaming Performance and Current Progressive-Rendering Limitations within the Production & Performance documentation, including lifecycle, security, and production behavior."
section: view
docsSection: view
pageId: view-operations-streaming-limitations
chapter: 127
book: production-integrations
group: production
status: operational
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/operations/streaming-limitations
morph: true
preserveScroll: true
titleStrategy: server
audiences: [operator, platform, application]
tags: [rawnode view, rnv, production, production & performance, deployment, performance, migration, streaming]
sourceFile: resources/views/docs/view/operations/streaming-limitations.md
---

# Streaming Performance and Current Progressive-Rendering Limitations

Learn Streaming Performance and Current Progressive-Rendering Limitations within the Production & Performance documentation, including lifecycle, security, and production behavior.

Production readiness is a system property: immutable manifests, bounded execution, trusted output, strict roots, cache warming, boot verification, release evidence, observability, rollback, and honest performance expectations must agree with one another.

> **Operational contract.** This page is part of the Production & Integrations book. Read the linked prerequisites and ownership notes before treating an isolated snippet as a complete deployment design.

## Why this matters

Streaming Performance and Current Progressive-Rendering Limitations affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Production & Integrations** and belongs to **Production & Performance**. Its stable URL is `/docs/1.x/view/operations/streaming-limitations`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- `view.iterate()` and `view.stream()` currently render the complete document before slicing it into bounded chunks.
- `res.streamView()` adds request data, transport backpressure, cancellation, HTML defaults, and SDSPA policy.
- The current implementation is buffered-render delivery, not compiler-native shell-first progressive SSR.

`view.iterate()` and `view.stream()` currently render the complete document before slicing it into bounded chunks. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

`res.streamView()` adds request data, transport backpressure, cancellation, HTML defaults, and SDSPA policy. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

The current implementation is buffered-render delivery, not compiler-native shell-first progressive SSR. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical production & performance surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```js
return res.streamView(
  'reports.audit',
  { entries },
  {
    chunkSize: 64 * 1024,
    maxBytes: 64 * 1024 * 1024,
    signal: req.signal,
  },
);
```

## How the runtime handles it

When `docs.view.operations.streaming-limitations` is requested, RawNode resolves the logical source `resources/views/docs/view/operations/streaming-limitations.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Automate precompile, integrity verification, warm-up, health, smoke tests, rollback, and post-deploy monitoring. A production page is not complete until a direct request and an SDSPA navigation both pass.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Use strict CSP, trusted values, same-origin asset policy, verified manifests, non-public diagnostics, and release gates that fail on security findings.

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

- `src/view/manifest/precompile.js`
- `src/view/runtime/ViewRuntime.js`
- `src/routes/http/Response.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [RawNode View Performance Model](/docs/1.x/view/operations/performance)
- [Compatibility and Migration Guide](/docs/1.x/view/operations/migration)
