---
title: RawNode SDSPA Troubleshooting — Region Missing from Destination
description: Fix required region extraction or markup.
docPath: sdspa/troubleshooting/region-missing
docsSection: sdspa-troubleshooting
tocDepth: 4
group: targets-layouts
keywords: troubleshooting, region missing from destination
---

# Region Missing from Destination

**Symptom:** A required region cannot be committed.

## Likely cause

The current or destination document does not contain the declared selector.

## Diagnosis

1. Confirm the region selector exists in the selected layout.
2. Render region HTML from the same server document.
3. Use `#layout-menu` for the official docs sidebar.
4. Run `sdspa:regions:doctor`.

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

- [Required Module Failed](/docs/1.x/sdspa/troubleshooting/required-module-failure)
- [Module Dependencies and Cycles](/docs/1.x/sdspa/troubleshooting/module-dependencies)
- [Page Works Only After Refresh](/docs/1.x/sdspa/troubleshooting/refresh-required)
- [Generated Route Was Not Activated](/docs/1.x/sdspa/troubleshooting/route-not-activated)
