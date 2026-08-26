---
title: "Reserved Helpers, Safe Data Bags, and Root Security"
description: "Learn Reserved Helpers, Safe Data Bags, and Root Security within the Security documentation, including lifecycle, security, and production behavior."
section: view
docsSection: view
pageId: view-security-helpers-data-roots
chapter: 82
book: runtime-foundation
group: security
status: advanced
contentStatus: published
since: 1.0.0
toc: true
tocDepth: 4
layout: layouts.docs
regions: [#layout-menu, #docs-toc-nav, #docs-mobile-toc-nav]
canonical: /docs/1.x/view/security/helpers-data-roots
morph: true
preserveScroll: true
titleStrategy: server
audiences: [application, operator, security]
tags: [rawnode view, rnv, security, trusted html, csp, url policy, reserved, helpers]
sourceFile: resources/views/docs/view/security/helpers-data-roots.md
---

# Reserved Helpers, Safe Data Bags, and Root Security

Learn Reserved Helpers, Safe Data Bags, and Root Security within the Security documentation, including lifecycle, security, and production behavior.

View security is contextual. Escaped output, raw HTML, attributes, URLs, scripts, styles, JSON, import-map entries, root paths, and public browser state require different policies. Production and strict profiles fail closed instead of relying on template authors to remember every sink.

> **Advanced contract.** This page is part of the Runtime & Production Foundations book. Read the linked prerequisites and ownership notes before treating an isolated snippet as a complete deployment design.

## Why this matters

Reserved Helpers, Safe Data Bags, and Root Security affects more than template syntax. It determines which RawNode subsystem owns the work, what data may cross the rendering boundary, how cancellation and failure propagate, and what must be frozen or verified before production. The canonical documentation keeps those concerns together so a developer does not learn a convenient API while missing its security, cache, or lifecycle contract.

Within the documentation progression, this page follows **Runtime & Production Foundations** and belongs to **Security**. Its stable URL is `/docs/1.x/view/security/helpers-data-roots`, and the same catalogue entry drives route registration, navigation, search, sitemap output, warming, and previous/next links.

## Core contract

- Helpers are registered once and merged into render data as callable values.
- Request-specific helpers should resolve request context lazily rather than storing it globally.
- Reserved helpers cannot be shadowed under hardened profiles.

Helpers are registered once and merged into render data as callable values. This boundary is important because it keeps the framework composable and prevents application code from duplicating internal lifecycle work.

Request-specific helpers should resolve request context lazily rather than storing it globally. The implementation is designed so the same contract can be inspected, tested, and verified before a production deployment.

Reserved helpers cannot be shadowed under hardened profiles. Treat this as part of the public behavior of the feature, not merely an implementation detail hidden behind a convenience method.

## Smallest working example

The following example uses the canonical security surface. It is intentionally small enough to copy, but it keeps the ownership boundary visible.

```js
const trusted = view.security.trusted(renderedHtml, {
  source: 'reviewed-markdown-renderer',
});

return res.render('articles.show', { trusted });
```

```rnv
<article>{!! trusted !!}</article>
```

## How the runtime handles it

When `docs.view.security.helpers-data-roots` is requested, RawNode resolves the logical source `resources/views/docs/view/security/helpers-data-roots.md` inside the configured View root. The selected compatibility profile supplies default security, cache, manifest, and budget behavior. The compiler or Markdown pipeline produces the rendering result, and the owning transport decides whether that result becomes an HTML response, a structured Universal result, a bounded stream, or an SDSPA page descriptor.

The render execution carries one cancellation signal and one bounded context. Includes, components, layouts, callbacks, Markdown transforms, and browser descriptors do not create independent request state. This is how RawNode keeps errors attributable, prevents duplicate work, and makes teardown deterministic.

## Production guidance

Use branded trusted values for raw output, CSP nonces for executable content, URL allowlists, root enforcement, safe data bags, and production profiles that fail closed on policy or manifest mismatch.

Use the production profile only after precompilation and verification have succeeded. A locked deployment should use immutable build identities, reject stale or unauthorized artifacts, keep dynamic registration disabled, and retain a known-good generation for rollback. Operational commands should emit machine-readable evidence so CI can fail the release before traffic reaches an invalid page.

## Security considerations

Security helpers are authoritative and must not be shadowed by controller data. Branded values are purpose-specific: trusted HTML is not automatically trusted script or style content.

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

- `src/view/security/ViewSecurityPolicy.js`
- `src/view/security/TrustedValues.js`
- `src/view/runtime/ViewDataBag.js`

The source defines the contract; this guide explains how to apply it. When a method, command, profile, or status changes, the documentation catalogue and generated reference inventories must be regenerated and the release gate rerun.

## Related pages

- [Attribute, URL, Inline Script, and CSP Security](/docs/1.x/view/security/attributes-urls-scripts-csp)
- [View Cache Architecture and Cache Layers](/docs/1.x/view/caching)
