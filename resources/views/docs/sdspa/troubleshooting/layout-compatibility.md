---
title: RawNode SDSPA Troubleshooting — Layout Compatibility Mismatch
description: Diagnose incompatible layout identity.
docPath: sdspa/troubleshooting/layout-compatibility
docsSection: sdspa-troubleshooting
tocDepth: 4
group: targets-layouts
keywords: troubleshooting, layout compatibility mismatch
---

# Layout Compatibility Mismatch

**Symptom:** Navigation unexpectedly replaces the document or refuses to preserve the shell.

## Likely cause

Layout key, version, target, build ID, or import-map identity differs.

## Diagnosis

1. Compare current and destination layout descriptors.
2. Deploy the shell and its assets as one build.
3. Avoid changing the compatibility key for cosmetic page changes.
4. Use hard fallback on truly incompatible deployments.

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

- [Invalid Page Target](/docs/1.x/sdspa/troubleshooting/invalid-page-target)
- [Invalid Layout Target](/docs/1.x/sdspa/troubleshooting/invalid-layout-target)
- [Cross-Origin Asset Rejected](/docs/1.x/sdspa/troubleshooting/cross-origin-asset)
- [Module Specifier Outside Allowed Prefixes](/docs/1.x/sdspa/troubleshooting/module-specifier-prefix)
