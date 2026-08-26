---
title: RawNode SDSPA Troubleshooting — Invalid Page Target
description: Fix invalid or missing page target selectors.
docPath: sdspa/troubleshooting/invalid-page-target
docsSection: sdspa-troubleshooting
tocDepth: 4
group: targets-layouts
keywords: troubleshooting, invalid page target
---

# Invalid Page Target

**Symptom:** The page target selector is invalid or not present in the destination/current document.

## Likely cause

Route, layout, or descriptor target drift.

## Diagnosis

1. Compare route `target`, layout `pageTarget`, and document markup.
2. Use a stable ID such as `#app`.
3. Clear View caches after changing the layout.
4. Run `sdspa:layout:doctor`.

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

- [Troubleshooting](/docs/1.x/sdspa/troubleshooting)
- [Invalid Layout Target](/docs/1.x/sdspa/troubleshooting/invalid-layout-target)
- [Layout Compatibility Mismatch](/docs/1.x/sdspa/troubleshooting/layout-compatibility)
- [Cross-Origin Asset Rejected](/docs/1.x/sdspa/troubleshooting/cross-origin-asset)
