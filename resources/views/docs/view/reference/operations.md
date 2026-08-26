---
title: "CLI, Configuration, Environment, Profiles, Manifests, Errors, Events, and Metrics Reference"
description: "Reference the stable contracts, signatures, configuration, and compatibility behavior for CLI, Configuration, Environment, Profiles, Manifests, Errors, Events, and Metrics Reference."
section: view
docsSection: view
pageId: view-reference-operations
chapter: 149
book: reference-internals
group: reference
status: stable
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/reference/operations
morph: true
preserveScroll: true
titleStrategy: server
audiences: [application, extension, operator]
tags: [rawnode view, rnv, reference, api, directives, configuration, cli, environment]
sourceFile: resources/views/docs/view/reference/operations.md
---

# CLI, Configuration, Environment, Profiles, Manifests, Errors, Events, and Metrics Reference

Reference the stable contracts, signatures, configuration, and compatibility behavior for CLI, Configuration, Environment, Profiles, Manifests, Errors, Events, and Metrics Reference.

This reference page is generated from current public contracts and the canonical documentation catalogue. It is designed for exact lookup after the conceptual guides have established ownership, security, and lifecycle rules.

## Why this matters

CLI, Configuration, Environment, Profiles, Manifests, Errors, Events, and Metrics Reference affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Reference & Internals** and belongs to **Reference**. Its stable URL is `/docs/1.x/view/reference/operations`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- CLI signatures, configuration, environment, profiles, manifests, errors, events, and metrics are generated or verified against current source.
- Machine output and exit codes are part of automation contracts.
- Internal and advanced surfaces are labeled rather than presented as universal defaults.

CLI signatures, configuration, environment, profiles, manifests, errors, events, and metrics are generated or verified against current source. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

Machine output and exit codes are part of automation contracts. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

Internal and advanced surfaces are labeled rather than presented as universal defaults. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical reference surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```text
Commands:
- view:accessibility
- view:cache:forget {key}
- view:cache:graph
- view:cache:status
- view:catalog
- view:clear
- view:companions
- view:component:render
- view:component:story {id}
- view:component:validate {id}
- view:components
- view:composers
- view:creators
- view:dependencies {view?}
- view:diff
- view:directive:validate {id}
- view:directives
- view:doctor
- view:filters
- view:globals
- view:graph
- view:health
- view:helper:test
- view:helpers
- view:integrations
- view:islands
- view:layout:validate {id}
- view:layouts
- view:lint
- view:macro:validate {id}
- view:macros
- view:manifest:build
- view:manifest:diff
- view:manifest:fingerprint
- view:manifest:inspect
- view:manifest:verify
- view:markdown:compile
- view:markdown:components
- view:markdown:doctor
- view:markdown:scan {view?}
- view:metrics
- view:namespaces
- view:partials
- view:precompile
- view:preview
- view:profile
- view:profile:compare
- view:prometheus
- view:references {view?}
- view:release:evidence
- view:release:gate
- view:release:plan
- view:release:report
- view:render
- view:scenario {id}
- view:security
- view:show {id}
- view:slow
- view:snapshots {id} {--update}
- view:source {view}
- view:sources
- view:stories {subject?}
- view:story:show {id}
- view:studio:doctor
- view:studio:refresh
- view:studio:serve
- view:studio:snapshot
- view:tenants
- view:themes
- view:universal:catalog
- view:universal:doctor {view?}
- view:universal:inspect {view}
- view:universal:manifest
- view:universal:manifest:verify {manifest?}
- view:universal:parity
- view:universal:security
- view:validate
- view:variables {id}
- view:warm
- view:watch
```

## How the runtime handles it

When `docs.view.reference.operations` is requested, RawNode resolves the logical source `resources/views/docs/view/reference/operations.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Regenerate inventories from source during release, link each contract to its guide, and mark compatibility, operational, internal, or advanced status explicitly.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Reference entries identify security-sensitive parameters and link to the governing policy rather than presenting unsafe defaults in isolation.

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
- `types/view/index.d.ts`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [RNV, Directives, Helpers, Globals, Components, Attributes, and Slots Reference](/docs/1.x/view/reference/rnv)
- [Internals, Architecture Diagrams, Extension Authoring, Testing, and Contributor Guide](/docs/1.x/view/internals)
