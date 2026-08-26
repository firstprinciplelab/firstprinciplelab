---
title: RawNode SDSPA Troubleshooting — Invalid Layout Target
description: Fix invalid or missing persistent layout selectors.
docPath: sdspa/troubleshooting/invalid-layout-target
docsSection: sdspa-troubleshooting
tocDepth: 4
group: targets-layouts
keywords: troubleshooting, invalid layout target
---

# Invalid Layout Target

**Symptom:** The layout target selector is invalid or missing.

## Likely cause

The page selected a docs layout but retained the application target, or vice versa.

## Diagnosis

1. Match `layouts.app` with `#rn-layout` and the official docs shell with `#rn-docs-layout`.
2. Inspect `data-rn-sdspa-layout-target` on the rendered document.
3. Use one canonical shell contract.
4. Test direct and intercepted navigation.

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
- [Invalid Page Target](/docs/1.x/sdspa/troubleshooting/invalid-page-target)
- [Layout Compatibility Mismatch](/docs/1.x/sdspa/troubleshooting/layout-compatibility)
- [Cross-Origin Asset Rejected](/docs/1.x/sdspa/troubleshooting/cross-origin-asset)
