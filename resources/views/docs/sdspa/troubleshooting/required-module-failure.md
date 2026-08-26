---
title: RawNode SDSPA Troubleshooting — Required Module Failed
description: Diagnose import or mount failure.
docPath: sdspa/troubleshooting/required-module-failure
docsSection: sdspa-troubleshooting
tocDepth: 4
group: assets-modules
keywords: troubleshooting, required module failed
---

# Required Module Failed

**Symptom:** The DOM may be available, but the transaction fails during module preparation or activation.

## Likely cause

Import failed, hook is missing, dependency failed, or hook exceeded timeout.

## Diagnosis

1. Import the module URL in the browser console.
2. Verify exported hook names.
3. Link cleanup to AbortSignal.
4. Inspect integration and lifecycle diagnostics.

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

- [Module Specifier Outside Allowed Prefixes](/docs/1.x/sdspa/troubleshooting/module-specifier-prefix)
- [Required Asset Failed](/docs/1.x/sdspa/troubleshooting/required-asset-failure)
- [Module Dependencies and Cycles](/docs/1.x/sdspa/troubleshooting/module-dependencies)
- [Region Missing from Destination](/docs/1.x/sdspa/troubleshooting/region-missing)
