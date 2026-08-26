---
title: RawNode SDSPA Troubleshooting — Module Specifier Outside Allowed Prefixes
description: Correct bare or disallowed module specifiers.
docPath: sdspa/troubleshooting/module-specifier-prefix
docsSection: sdspa-troubleshooting
tocDepth: 4
group: assets-modules
keywords: troubleshooting, module specifier outside allowed prefixes
---

# Module Specifier Outside Allowed Prefixes

**Symptom:** A module specifier is outside allowed prefixes.

## Likely cause

A Studio definition ID was passed as though it were a browser import specifier.

## Diagnosis

1. Use a concrete `/assets/js/...` URL or valid `#` import-map specifier.
2. Reference the normalized module definition instead of a bare ID.
3. Run `sdspa:importmap:doctor`.
4. Keep the prefix allowlist narrow.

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

- [Layout Compatibility Mismatch](/docs/1.x/sdspa/troubleshooting/layout-compatibility)
- [Cross-Origin Asset Rejected](/docs/1.x/sdspa/troubleshooting/cross-origin-asset)
- [Required Asset Failed](/docs/1.x/sdspa/troubleshooting/required-asset-failure)
- [Required Module Failed](/docs/1.x/sdspa/troubleshooting/required-module-failure)
