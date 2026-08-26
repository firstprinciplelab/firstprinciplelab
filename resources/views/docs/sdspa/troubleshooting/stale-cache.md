---
title: RawNode SDSPA Troubleshooting — Stale Page Cache
description: Invalidate stale page or descriptor cache.
docPath: sdspa/troubleshooting/stale-cache
docsSection: sdspa-troubleshooting
tocDepth: 4
group: navigation-lifecycle
keywords: troubleshooting, stale page cache
---

# Stale Page Cache

**Symptom:** Navigation returns old content or old descriptors.

## Likely cause

Page cache or View cache outlived a source or authorization change.

## Diagnosis

1. Run `node raw view:clear` after view renames/format changes.
2. Clear the browser page cache through `RawNode.sdspa.clearCache()`.
3. Use private cache for user/tenant pages.
4. Tag or shorten TTL for frequently changing destinations.

## Safe repair

- Correct the authoritative server/page/layout contract rather than patching one browser click path.
- Keep security validation enabled; widen an allowlist only for a verified resource.
- Clear stale server View state and browser page cache after structural changes.
- Repeat the direct-request and intercepted-navigation acceptance tests.

## Evidence to collect

```js
console.log(RawNode.sdspa.status());
console.log(RawNode.sdspa.trace());
```

## Related documentation

- [Build Identity Mismatch](/docs/1.x/sdspa/troubleshooting/build-identity)
- [Import-Map Identity Mismatch](/docs/1.x/sdspa/troubleshooting/import-map-identity)
- [Navigation Cancelled](/docs/1.x/sdspa/troubleshooting/navigation-cancelled)
- [Navigation Superseded](/docs/1.x/sdspa/troubleshooting/navigation-superseded)
