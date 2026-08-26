---
title: "Choosing and Migrating Between Profiles"
description: "Learn Choosing and Migrating Between Profiles within the Compatibility Profiles documentation, including lifecycle, security, and production behavior."
section: view
docsSection: view
pageId: view-profiles-migration
chapter: 92
book: runtime-foundation
group: profiles
status: advanced
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/profiles/migration
morph: true
preserveScroll: true
titleStrategy: server
audiences: [application, operator, platform]
tags: [rawnode view, rnv, profiles, compatibility profiles, compatibility, production, strict, choosing]
sourceFile: resources/views/docs/view/profiles/migration.md
---

# Choosing and Migrating Between Profiles

Learn Choosing and Migrating Between Profiles within the Compatibility Profiles documentation, including lifecycle, security, and production behavior.

Compatibility profiles make hardening additive. Compat preserves established behavior, enterprise adds budgets and diagnostics, production freezes runtime contracts and requires verified artifacts, strict rejects ambiguity, and test favors deterministic execution.

> **Advanced contract.** This page is part of the Runtime & Production Foundations book. Read the linked prerequisites and ownership notes before treating an isolated snippet as a complete deployment design.

## Why this matters

Choosing and Migrating Between Profiles affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Runtime & Production Foundations** and belongs to **Compatibility Profiles**. Its stable URL is `/docs/1.x/view/profiles/migration`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- Profiles are immutable presets with explicit overrides.
- A selected profile affects security, budgets, manifests, dynamic registration, and fallback behavior.
- Changing profile is a compatibility migration and must run the corpus.

Profiles are immutable presets with explicit overrides. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

A selected profile affects security, budgets, manifests, dynamic registration, and fallback behavior. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

Changing profile is a compatibility migration and must run the corpus. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical compatibility profiles surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```env
APP_ENV=production
VIEW_PROFILE=production
VIEW_MANIFEST_REQUIRED=true
VIEW_MANIFEST_VERIFY_INTEGRITY=true
VIEW_MANIFEST_LAZY_FALLBACK=false
```

## How the runtime handles it

When `docs.view.profiles.migration` is requested, RawNode resolves the logical source `resources/views/docs/view/profiles/migration.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Promote between profiles deliberately. Run the complete compatibility corpus before changing profile defaults and treat strict-profile failures as design feedback rather than exceptions to suppress.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Do not weaken a production profile silently through configuration defaults. Overrides should be explicit, observable, and reviewable.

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

- `src/view/compatibility/CompatibilityProfile.js`
- `src/view/configuration/ViewConfiguration.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [Compatibility Profiles: Complete Matrix](/docs/1.x/view/profiles)
- [Universal View Architecture and Runtime Ownership](/docs/1.x/view/universal)
