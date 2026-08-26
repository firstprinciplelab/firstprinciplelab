---
title: RawNode SDSPA Troubleshooting — Generated Route Was Not Activated
description: Import and invoke the generated registrar.
docPath: sdspa/troubleshooting/route-not-activated
docsSection: sdspa-troubleshooting
tocDepth: 4
group: routing-deployment
keywords: troubleshooting, generated route was not activated
---

# Generated Route Was Not Activated

**Symptom:** A generated route file exists, but the URL is 404.

## Likely cause

The registrar was never imported and invoked by a loaded route entry.

## Diagnosis

1. Import the registrar from `routes/web.js` or another loaded entry.
2. Invoke it before the wildcard fallback.
3. Run `sdspa:routes` and compare with the HTTP route list.
4. Do not assume nested route files execute automatically.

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

- [Region Missing from Destination](/docs/1.x/sdspa/troubleshooting/region-missing)
- [Page Works Only After Refresh](/docs/1.x/sdspa/troubleshooting/refresh-required)
- [Wildcard Route Captured the Page](/docs/1.x/sdspa/troubleshooting/wildcard-route)
- [Build Identity Mismatch](/docs/1.x/sdspa/troubleshooting/build-identity)
