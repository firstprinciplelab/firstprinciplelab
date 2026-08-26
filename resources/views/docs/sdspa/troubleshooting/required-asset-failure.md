---
title: RawNode SDSPA Troubleshooting — Required Asset Failed
description: Diagnose required style or script failure.
docPath: sdspa/troubleshooting/required-asset-failure
docsSection: sdspa-troubleshooting
tocDepth: 4
group: assets-modules
keywords: troubleshooting, required asset failed
---

# Required Asset Failed

**Symptom:** Navigation fails while preparing a required stylesheet, script, image, or other asset.

## Likely cause

The URL is missing, blocked, times out, or violates integrity/security policy.

## Diagnosis

1. Request the asset URL directly.
2. Check content type, integrity, nonce, and origin.
3. Inspect `sdspa:assets:doctor`.
4. Mark optional assets as optional only when the page remains correct without them.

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

- [Cross-Origin Asset Rejected](/docs/1.x/sdspa/troubleshooting/cross-origin-asset)
- [Module Specifier Outside Allowed Prefixes](/docs/1.x/sdspa/troubleshooting/module-specifier-prefix)
- [Required Module Failed](/docs/1.x/sdspa/troubleshooting/required-module-failure)
- [Module Dependencies and Cycles](/docs/1.x/sdspa/troubleshooting/module-dependencies)
