---
title: RawNode SDSPA Troubleshooting — Navigation Superseded
description: Handle a newer navigation replacing an older one.
docPath: sdspa/troubleshooting/navigation-superseded
docsSection: sdspa-troubleshooting
tocDepth: 4
group: navigation-lifecycle
keywords: troubleshooting, navigation superseded
---

# Navigation Superseded

**Symptom:** The error code is `SDSPA_NAVIGATION_SUPERSEDED`.

## Likely cause

A newer navigation replaced the active one.

## Diagnosis

1. Treat it as expected cancellation.
2. Pass AbortSignal to asynchronous work.
3. Do not show a global error toast for superseded navigation.
4. Confirm only the newest navigation commits.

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

- [Stale Page Cache](/docs/1.x/sdspa/troubleshooting/stale-cache)
- [Navigation Cancelled](/docs/1.x/sdspa/troubleshooting/navigation-cancelled)
- [DOM Commit Failed](/docs/1.x/sdspa/troubleshooting/dom-commit-failure)
- [Page Remained aria-busy](/docs/1.x/sdspa/troubleshooting/aria-busy)
