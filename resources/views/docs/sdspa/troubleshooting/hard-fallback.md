---
title: RawNode SDSPA Troubleshooting — Hard-Navigation Fallback
description: Understand why SDSPA intentionally fell back.
docPath: sdspa/troubleshooting/hard-fallback
docsSection: sdspa-troubleshooting
tocDepth: 4
group: routing-deployment
keywords: troubleshooting, hard-navigation fallback
---

# Hard-Navigation Fallback

**Symptom:** The browser performs a full document navigation.

## Likely cause

The destination is cross-origin, incompatible, invalid, unrecoverable, or the configured fallback is reload.

## Diagnosis

1. Inspect `hardFallbacks` in status metrics.
2. Check protocol and build compatibility.
3. Fix required asset/module/region failures.
4. Keep fallback enabled as a recovery path rather than routine navigation.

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

- [Page Remained aria-busy](/docs/1.x/sdspa/troubleshooting/aria-busy)
- [Multiple Navigation Owners](/docs/1.x/sdspa/troubleshooting/navigation-ownership)
