---
title: RawNode SDSPA Cookbook — Production Manifest Deployment
description: Compile and deploy a strict production manifest.
docPath: sdspa/cookbook/production-manifest
docsSection: sdspa-cookbook
tocDepth: 4
group: enterprise
keywords: cookbook, production manifest deployment
---

# Production Manifest Deployment

Compile and verify the Studio manifest as part of deployment.

## Result

This recipe produces a working **Production Manifest Deployment** using the canonical server and browser runtime.

## Steps

1. Freeze the definition graph before production traffic.
2. Build the manifest from the same source revision as server and browser assets.
3. Verify integrity and fingerprints.
4. Deploy build IDs and import-map identity with the manifest.

## Implementation

```bash
node raw sdspa:validate --all --strict --refresh
node raw sdspa:manifest:build --write --refresh
node raw sdspa:manifest:verify --required
node raw sdspa:manifest:fingerprint
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Nested Documentation Application](/docs/1.x/sdspa/cookbook/nested-documentation)
- [Multi-Tenant SDSPA Application](/docs/1.x/sdspa/cookbook/multi-tenant-application)
