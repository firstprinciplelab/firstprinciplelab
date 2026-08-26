---
title: RawNode SDSPA Troubleshooting — Navigation Cancelled
description: Understand deliberate cancellation.
docPath: sdspa/troubleshooting/navigation-cancelled
docsSection: sdspa-troubleshooting
tocDepth: 4
group: navigation-lifecycle
keywords: troubleshooting, navigation cancelled
---

# Navigation Cancelled

**Symptom:** The navigation reaches `cancelled`.

## Likely cause

A before hook returned false, user code aborted, or policy intentionally cancelled.

## Diagnosis

1. Inspect the navigation timeline and before listeners.
2. Use cancellation for deliberate guards, not routine errors.
3. Return a user-visible explanation when a form is dirty.
4. Ensure cleanup runs.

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

- [Import-Map Identity Mismatch](/docs/1.x/sdspa/troubleshooting/import-map-identity)
- [Stale Page Cache](/docs/1.x/sdspa/troubleshooting/stale-cache)
- [Navigation Superseded](/docs/1.x/sdspa/troubleshooting/navigation-superseded)
- [DOM Commit Failed](/docs/1.x/sdspa/troubleshooting/dom-commit-failure)
