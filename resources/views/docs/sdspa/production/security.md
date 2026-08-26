---
title: RawNode SDSPA — Security, CSP, Asset Validation, and Module Validation
description: Harden origins, scripts, nonces, assets, modules, manifests, and page contracts for production
docPath: sdspa/production/security
docsSection: sdspa
tocDepth: 4
chapter: 48
group: production
keywords: security, csp, asset validation, module validation
---

# Security, CSP, Asset Validation, and Module Validation

SDSPA security validates navigation origins, redirects, asset origins, module specifiers, inline executable content, nonces, descriptors, and manifest constraints before browser commit.

## In this chapter

- Same-origin is the default navigation and descriptor policy.
- Production profiles fail on cross-origin assets and reject inline scripts by default.
- Strict profile additionally requires nonces for scripts and disables classic/inline asset allowances by default.
- Module prefixes are security boundaries and must also resolve to browser-importable URLs or import-map entries.

## Canonical example

```js
static security = {
  sameOrigin: true,
  allowInlineScripts: false,
  allowedModulePrefixes: ['#', '/assets/js/'],
};
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Security, CSP, Asset Validation, and Module Validation describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [CLI, Generators, Recursive Generation, and Application Scaffolding](/docs/1.x/sdspa/studio/cli)
- [Configuration and Compatibility Profiles](/docs/1.x/sdspa/production/configuration)
- [Protocol, Page Descriptor, Headers, Build Identity, and Error Model](/docs/1.x/sdspa/production/protocol)
- [Performance, Observability, Testing, and Deployment](/docs/1.x/sdspa/production/operations)

## Source authority

- `src/sdspa/security/SdspaSecurityPolicy.js`
- `src/sdspa/security/SdspaNavigationPolicy.js`
- `src/sdspa/compatibility/CompatibilityProfile.js`
