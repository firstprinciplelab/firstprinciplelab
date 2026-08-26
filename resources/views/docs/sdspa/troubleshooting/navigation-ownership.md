---
title: RawNode SDSPA Troubleshooting — Multiple Navigation Owners
description: Remove competing router interception.
docPath: sdspa/troubleshooting/navigation-ownership
docsSection: sdspa-troubleshooting
tocDepth: 4
group: navigation-lifecycle
keywords: troubleshooting, multiple navigation owners
---

# Multiple Navigation Owners

**Symptom:** Multiple runtimes intercept links or history.

## Likely cause

Live, Reactive, legacy SPA code, or another router claims authority alongside SDSPA.

## Diagnosis

1. Keep `__RAWNODE_SDSPA_OWNER__` as `rawnode`.
2. Disable competing broad link interception.
3. Let integrations activate local behavior only.
4. Load the canonical browser entry once.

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

- [DOM Commit Failed](/docs/1.x/sdspa/troubleshooting/dom-commit-failure)
- [Page Remained aria-busy](/docs/1.x/sdspa/troubleshooting/aria-busy)
- [Hard-Navigation Fallback](/docs/1.x/sdspa/troubleshooting/hard-fallback)
