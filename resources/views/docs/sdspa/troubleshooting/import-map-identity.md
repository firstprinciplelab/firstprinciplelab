---
title: RawNode SDSPA Troubleshooting — Import-Map Identity Mismatch
description: Reconcile import-map identity and module resolution.
docPath: sdspa/troubleshooting/import-map-identity
docsSection: sdspa-troubleshooting
tocDepth: 4
group: assets-modules
keywords: troubleshooting, import-map identity mismatch
---

# Import-Map Identity Mismatch

**Symptom:** A destination module cannot resolve after a deployment.

## Likely cause

The current document import map differs from the destination descriptor.

## Diagnosis

1. Render the import map before module scripts.
2. Keep prefix mappings canonical.
3. Publish import-map build identity.
4. Reload on incompatible import-map changes.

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

- [Wildcard Route Captured the Page](/docs/1.x/sdspa/troubleshooting/wildcard-route)
- [Build Identity Mismatch](/docs/1.x/sdspa/troubleshooting/build-identity)
- [Stale Page Cache](/docs/1.x/sdspa/troubleshooting/stale-cache)
- [Navigation Cancelled](/docs/1.x/sdspa/troubleshooting/navigation-cancelled)
