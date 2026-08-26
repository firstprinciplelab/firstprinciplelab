---
title: "Manifest Taxonomy: View, Universal, and Studio"
description: "Operate Manifest Taxonomy: View, Universal, and Studio with deterministic diagnostics, bounded behavior, and release-safe controls."
section: view
docsSection: view
pageId: view-manifests
chapter: 86
book: runtime-foundation
group: manifests
status: operational
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/manifests
morph: true
preserveScroll: true
titleStrategy: server
audiences: [operator, platform]
tags: [rawnode view, rnv, manifests, manifest, integrity, build id, drift, taxonomy]
sourceFile: resources/views/docs/view/manifests/index.md
---

# Manifest Taxonomy: View, Universal, and Studio

Operate Manifest Taxonomy: View, Universal, and Studio with deterministic diagnostics, bounded behavior, and release-safe controls.

A production deployment uses immutable, verifiable artifacts. RawNode View has distinct View artifact, Universal View, and View Studio manifest concerns. Each records a different contract, and release validation verifies hashes, byte sizes, build identities, protocol compatibility, and root confinement before serving traffic.

> **Operational contract.** This page is part of the Runtime & Production Foundations book. Read the linked prerequisites and ownership notes before treating an isolated snippet as a complete deployment design.

## Why this matters

Manifest Taxonomy: View, Universal, and Studio affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Runtime & Production Foundations** and belongs to **Manifests**. Its stable URL is `/docs/1.x/view/manifests`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- The View artifact manifest describes server and DOM artifacts.
- The Universal View manifest authorizes descriptors, browser modules, state contracts, and protocol/build identities.
- The View Studio manifest records operational definitions and release evidence.

The View artifact manifest describes server and DOM artifacts. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

The Universal View manifest authorizes descriptors, browser modules, state contracts, and protocol/build identities. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

The View Studio manifest records operational definitions and release evidence. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical manifests surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```bash
node raw view:precompile --compiler=ir --hydrate=true
node raw view:manifest:verify --production
node raw view:universal:manifest
node raw view:universal:manifest:verify --strict
```

## How the runtime handles it

When `docs.view.manifests.index` is requested, RawNode resolves the logical source `resources/views/docs/view/manifests/index.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Publish atomically, verify before activation, retain a previous generation for rollback, and fail boot when a required artifact or hash is missing. Do not silently fall back to lazy compilation in a locked production profile.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Treat manifests as untrusted deployment input until schema, root, path, hash, byte, compiler, and build checks succeed.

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

- `src/view/manifest/ViewManifest.js`
- `src/view/manifest/precompile.js`
- `src/view/universal/manifest/UniversalViewManifest.js`
- `src/view/studio/manifest/ViewStudioManifestManager.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [Invalidation, Warming, Watch Mode, and Cache Diagnostics](/docs/1.x/view/caching/invalidation-warming-watch)
- [The View Artifact Manifest](/docs/1.x/view/manifests/view-artifact)
