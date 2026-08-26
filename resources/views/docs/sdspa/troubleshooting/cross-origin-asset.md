---
title: RawNode SDSPA Troubleshooting — Cross-Origin Asset Rejected
description: Correct origin policy or asset URLs.
docPath: sdspa/troubleshooting/cross-origin-asset
docsSection: sdspa-troubleshooting
tocDepth: 4
group: assets-modules
keywords: troubleshooting, cross-origin asset rejected
---

# Cross-Origin Asset Rejected

**Symptom:** A 403 reports that a cross-origin asset was rejected.

## Likely cause

The destination declared an origin outside the configured allowlist.

## Diagnosis

1. Prefer same-origin public assets.
2. Add only explicitly trusted origins to the policy.
3. Do not disable cross-origin failure globally in production.
4. Inspect the descriptor asset URL and redirect chain.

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

- [Invalid Layout Target](/docs/1.x/sdspa/troubleshooting/invalid-layout-target)
- [Layout Compatibility Mismatch](/docs/1.x/sdspa/troubleshooting/layout-compatibility)
- [Module Specifier Outside Allowed Prefixes](/docs/1.x/sdspa/troubleshooting/module-specifier-prefix)
- [Required Asset Failed](/docs/1.x/sdspa/troubleshooting/required-asset-failure)
