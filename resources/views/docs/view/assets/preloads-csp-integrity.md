---
title: "Module Preloads, CSP, Integrity, Profiles, and Diagnostics"
description: "Learn Module Preloads, CSP, Integrity, Profiles, and Diagnostics within the Assets & Import Maps documentation, including lifecycle, security, and production behavior."
section: view
docsSection: view
pageId: view-assets-preloads-csp-integrity
chapter: 67
book: assets-compilation
group: assets
status: advanced
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/assets/preloads-csp-integrity
morph: true
preserveScroll: true
titleStrategy: server
audiences: [application, operator, security, universal]
tags: [rawnode view, rnv, assets, assets & import maps, import map, modules, preload, module]
sourceFile: resources/views/docs/view/assets/preloads-csp-integrity.md
---

# Module Preloads, CSP, Integrity, Profiles, and Diagnostics

Learn Module Preloads, CSP, Integrity, Profiles, and Diagnostics within the Assets & Import Maps documentation, including lifecycle, security, and production behavior.

View asset helpers and import maps connect server-rendered documents to build-free browser modules. The import-map manager resolves exact and prefix specifiers, validates policy, renders one stable map, emits module preloads, and coordinates CSP nonces, integrity, and build identity.

> **Advanced contract.** This page is part of the Assets, Import Maps & Compilation book. Read the linked prerequisites and ownership notes before treating an isolated snippet as a complete deployment design.

## Why this matters

Module Preloads, CSP, Integrity, Profiles, and Diagnostics affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Assets, Import Maps & Compilation** and belongs to **Assets & Import Maps**. Its stable URL is `/docs/1.x/view/assets/preloads-csp-integrity`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- Import maps use exact and longest-prefix resolution.
- The map must appear before dependent module scripts.
- Production policy verifies allowed origins, byte limits, and required specifiers.

Import maps use exact and longest-prefix resolution. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

The map must appear before dependent module scripts. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

Production policy verifies allowed origins, byte limits, and required specifiers. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical assets & import maps surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```rnv
@importmap

<script type="module">
  import { signal } from '#reactivity';
</script>
```

## How the runtime handles it

When `docs.view.assets.preloads-csp-integrity` is requested, RawNode resolves the logical source `resources/views/docs/view/assets/preloads-csp-integrity.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Render the import map before module scripts, freeze production policy, require same-origin or allowlisted origins, verify integrity, and ensure every page module is present in the deployment manifest.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Reject cross-origin or inline executable assets unless policy explicitly permits them. Import-map specifiers and targets are security-sensitive configuration.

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

- `src/view/importmap/ImportMapManager.js`
- `src/view/importmap/ImportMapPolicy.js`
- `src/foundation/providers/ViewServiceProvider.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [Scopes, Module Resolution, and Import Map Render State](/docs/1.x/view/assets/scopes-resolution-state)
- [How View Compilation Works](/docs/1.x/view/compilation)
