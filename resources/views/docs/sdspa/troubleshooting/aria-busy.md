---
title: RawNode SDSPA Troubleshooting — Page Remained aria-busy
description: Clean up accessibility state after failure.
docPath: sdspa/troubleshooting/aria-busy
docsSection: sdspa-troubleshooting
tocDepth: 4
group: navigation-lifecycle
keywords: troubleshooting, page remained aria-busy
---

# Page Remained aria-busy

**Symptom:** The interface remains marked busy after navigation.

## Likely cause

Page module or integration cleanup failed to clear busy state, or ready/error handling did not finish.

## Diagnosis

1. Inspect terminal state.
2. Remove busy attributes in cleanup/unmount.
3. Ensure error and cancellation paths finalize UI state.
4. Use lifecycle diagnostics.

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

- [Navigation Superseded](/docs/1.x/sdspa/troubleshooting/navigation-superseded)
- [DOM Commit Failed](/docs/1.x/sdspa/troubleshooting/dom-commit-failure)
- [Multiple Navigation Owners](/docs/1.x/sdspa/troubleshooting/navigation-ownership)
- [Hard-Navigation Fallback](/docs/1.x/sdspa/troubleshooting/hard-fallback)
