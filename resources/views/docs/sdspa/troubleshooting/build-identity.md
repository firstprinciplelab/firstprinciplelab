---
title: RawNode SDSPA Troubleshooting — Build Identity Mismatch
description: Reconcile server and browser build identity.
docPath: sdspa/troubleshooting/build-identity
docsSection: sdspa-troubleshooting
tocDepth: 4
group: routing-deployment
keywords: troubleshooting, build identity mismatch
---

# Build Identity Mismatch

**Symptom:** Navigation hard reloads or reports build incompatibility.

## Likely cause

Server, shell, browser assets, or descriptor build IDs are from different releases.

## Diagnosis

1. Deploy atomically or with compatible rolling-release rules.
2. Use content-addressed browser assets.
3. Verify layout build IDs.
4. Do not cache an old HTML shell with a new manifest.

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

- [Generated Route Was Not Activated](/docs/1.x/sdspa/troubleshooting/route-not-activated)
- [Wildcard Route Captured the Page](/docs/1.x/sdspa/troubleshooting/wildcard-route)
- [Import-Map Identity Mismatch](/docs/1.x/sdspa/troubleshooting/import-map-identity)
- [Stale Page Cache](/docs/1.x/sdspa/troubleshooting/stale-cache)
