---
title: RawNode SDSPA Cookbook — Multi-Tenant SDSPA Application
description: Resolve tenant-aware data, policies, and shell state.
docPath: sdspa/cookbook/multi-tenant-application
docsSection: sdspa-cookbook
tocDepth: 4
group: enterprise
keywords: cookbook, multi-tenant sdspa application
---

# Multi-Tenant SDSPA Application

Resolve tenant authority on the server and keep tenant-specific pages private.

## Result

This recipe produces a working **Multi-Tenant SDSPA Application** using the canonical server and browser runtime.

## Steps

1. Resolve the tenant before page data or authorization.
2. Include tenant identity in server-side cache boundaries.
3. Do not reuse private page descriptors across tenants.
4. Audit modules, assets, and redirects for cross-tenant leakage.

## Implementation

```js
static async data({ request, signal }) {
  signal?.throwIfAborted?.();
  const tenant = request.tenant;
  if (!tenant) throw Object.assign(new Error('Tenant required.'), { status: 404 });
  return { tenant, dashboard: await service.forTenant(tenant.id, { signal }) };
}
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Editor Workspace](/docs/1.x/sdspa/cookbook/editor-workspace)
- [Nested Documentation Application](/docs/1.x/sdspa/cookbook/nested-documentation)
- [Production Manifest Deployment](/docs/1.x/sdspa/cookbook/production-manifest)
