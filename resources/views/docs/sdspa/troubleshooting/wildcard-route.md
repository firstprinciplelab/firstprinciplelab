---
title: RawNode SDSPA Troubleshooting — Wildcard Route Captured the Page
description: Correct route ordering before fallbacks.
docPath: sdspa/troubleshooting/wildcard-route
docsSection: sdspa-troubleshooting
tocDepth: 4
group: routing-deployment
keywords: troubleshooting, wildcard route captured the page
---

# Wildcard Route Captured the Page

**Symptom:** The page is captured by a generic route or 404.

## Likely cause

Route registration order places a wildcard or broad parameter route first.

## Diagnosis

1. Register static and deeply nested routes first.
2. Register companion documentation contexts before generic docs slugs.
3. Keep the fallback last.
4. Add route-order regression tests.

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

- [Page Works Only After Refresh](/docs/1.x/sdspa/troubleshooting/refresh-required)
- [Generated Route Was Not Activated](/docs/1.x/sdspa/troubleshooting/route-not-activated)
- [Build Identity Mismatch](/docs/1.x/sdspa/troubleshooting/build-identity)
- [Import-Map Identity Mismatch](/docs/1.x/sdspa/troubleshooting/import-map-identity)
