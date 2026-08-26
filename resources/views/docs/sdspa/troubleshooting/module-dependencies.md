---
title: RawNode SDSPA Troubleshooting — Module Dependencies and Cycles
description: Resolve missing dependencies and cycles.
docPath: sdspa/troubleshooting/module-dependencies
docsSection: sdspa-troubleshooting
tocDepth: 4
group: assets-modules
keywords: troubleshooting, module dependencies and cycles
---

# Module Dependencies and Cycles

**Symptom:** Module preparation reports a missing dependency or cycle.

## Likely cause

Descriptor dependency IDs do not form an acyclic graph.

## Diagnosis

1. Run asset/dependency graph diagnostics.
2. Use stable unique IDs.
3. Remove circular activation assumptions.
4. Move shared functionality into a lower-level dependency.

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

- [Required Asset Failed](/docs/1.x/sdspa/troubleshooting/required-asset-failure)
- [Required Module Failed](/docs/1.x/sdspa/troubleshooting/required-module-failure)
- [Region Missing from Destination](/docs/1.x/sdspa/troubleshooting/region-missing)
- [Page Works Only After Refresh](/docs/1.x/sdspa/troubleshooting/refresh-required)
