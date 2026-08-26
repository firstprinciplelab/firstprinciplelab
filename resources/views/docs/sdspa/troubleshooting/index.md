---
title: RawNode SDSPA Troubleshooting — Troubleshooting
description: Diagnose SDSPA configuration and runtime failures.
docPath: sdspa/troubleshooting
docsSection: sdspa-troubleshooting
tocDepth: 4
group: targets-layouts
keywords: troubleshooting, troubleshooting
---

# Troubleshooting

**Symptom:** Use symptoms and error codes to select a focused diagnostic page.

## Likely cause

A failed navigation should be diagnosed by phase: request, protocol validation, preparation, leaving, commit, activation, or recovery.

## Diagnosis

1. Capture the browser `status()` and `trace()` output.
2. Run the matching Studio doctor.
3. Inspect the server error code and request/trace IDs.
4. Reproduce through both a direct request and an intercepted navigation.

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
- [Layout Compatibility Mismatch](/docs/1.x/sdspa/troubleshooting/layout-compatibility)
