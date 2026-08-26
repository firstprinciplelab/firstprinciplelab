---
title: RawNode SDSPA — Performance, Observability, Testing, and Deployment
description: Measure navigation and event-loop behavior, diagnose production flow, test contracts, and deploy safely
docPath: sdspa/production/operations
docsSection: sdspa
tocDepth: 4
chapter: 50
group: production
keywords: performance, observability, testing, deployment
---

# Performance, Observability, Testing, and Deployment

Production readiness requires source validation, content and route tests, browser navigation acceptance, bounded caches and histories, observability, and deployment discipline around build identities.

## In this chapter

- Metrics and traces record navigation, assets, errors, and histories within configured bounds.
- Health checks validate manager, manifest, client script configuration, targets, and view-format capabilities.
- Studio doctors and manifest verification belong in deployment gates.
- Deploy server, browser assets, import map, manifest, and build IDs as one compatible release.

## Canonical example

```bash
node raw sdspa:studio:doctor --refresh
node raw sdspa:manifest:verify --required
node raw sdspa:security:doctor
node raw sdspa:assets:doctor
node raw sdspa:importmap:doctor
node raw serve
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Performance, Observability, Testing, and Deployment describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

## Production guidance

- Keep the server authoritative for routing, authorization, validation, status codes, redirects, and page data.
- Use one canonical browser client and avoid installing a second link/history owner.
- Declare required assets, modules, regions, and compatibility identities explicitly when they differ from inherited defaults.
- Run the relevant Studio doctor, validation, manifest, and browser acceptance checks before deployment.

## Common mistakes

- Treating a page as HTML only and omitting required assets, modules, head state, or region changes.
- Using different target or layout identities for direct requests and intercepted navigation.
- Copying internal descriptor plumbing into every application route instead of using the supported authoring surface.
- Assuming browser state can replace server authorization or tenant resolution.

## Related documentation

- [Security, CSP, Asset Validation, and Module Validation](/docs/1.x/sdspa/production/security)
- [Protocol, Page Descriptor, Headers, Build Identity, and Error Model](/docs/1.x/sdspa/production/protocol)

## Source authority

- `src/sdspa/observability/SdspaMetrics.js`
- `src/sdspa/observability/SdspaTrace.js`
- `src/sdspa/observability/SdspaHealth.js`
- `src/sdspa/observability/SdspaDiagnostics.js`
