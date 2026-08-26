---
title: RawNode SDSPA Troubleshooting — Page Works Only After Refresh
description: Trace incomplete first-navigation activation.
docPath: sdspa/troubleshooting/refresh-required
docsSection: sdspa-troubleshooting
tocDepth: 4
group: navigation-lifecycle
keywords: troubleshooting, page works only after refresh
---

# Page Works Only After Refresh

**Symptom:** The first navigation shows HTML but behavior or styling appears only after refresh.

## Likely cause

Assets or modules were not declared as part of the page transaction, or a legacy script expected document load.

## Diagnosis

1. Declare page CSS and modules in the destination contract.
2. Move initialization into mount/activate hooks.
3. Do not rely on DOMContentLoaded for page-scoped behavior.
4. Verify the ready event occurs only after required activation.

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

- [Module Dependencies and Cycles](/docs/1.x/sdspa/troubleshooting/module-dependencies)
- [Region Missing from Destination](/docs/1.x/sdspa/troubleshooting/region-missing)
- [Generated Route Was Not Activated](/docs/1.x/sdspa/troubleshooting/route-not-activated)
- [Wildcard Route Captured the Page](/docs/1.x/sdspa/troubleshooting/wildcard-route)
