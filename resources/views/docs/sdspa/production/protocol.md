---
title: RawNode SDSPA — Protocol, Page Descriptor, Headers, Build Identity, and Error Model
description: Understand the server-browser envelope, protocol versions, headers, fingerprints, build compatibility, and errors
docPath: sdspa/production/protocol
docsSection: sdspa
tocDepth: 4
chapter: 49
group: production
keywords: protocol, page descriptor, headers, build identity, errors
---

# Protocol, Page Descriptor, Headers, Build Identity, and Error Model

Protocol version 3 is canonical, version 2 is supported, and the page descriptor is the complete server-to-browser destination contract.

## In this chapter

- Canonical media types are `application/vnd.rawnode.sdspa+json` and `text/vnd.rawnode.sdspa+html`.
- Request detection recognizes four headers and four query aliases.
- Build and import-map identities protect persistent-shell compatibility across deployments.
- Server and browser error types carry stable codes and lifecycle phases.

## Canonical example

| Constant | Value |
| --- | --- |
| ENABLED | X-RawNode-SDSPA |
| ACCEPTED | X-RawNode-SDSPA-Accepted |
| VERSION | X-RawNode-SDSPA-Version |
| NAVIGATION_ID | X-RawNode-SDSPA-Navigation |
| TARGET | X-RawNode-SDSPA-Target |
| LAYOUT_TARGET | X-RawNode-SDSPA-Layout-Target |
| LAYOUT | X-RawNode-SDSPA-Layout |
| LAYOUT_BUILD | X-RawNode-SDSPA-Layout-Build |
| IMPORT_MAP | X-RawNode-SDSPA-Import-Map |
| BUILD | X-RawNode-SDSPA-Build |
| COMPONENT | X-RawNode-SDSPA-Component |
| PAGE_MODULES | X-RawNode-SDSPA-Page-Modules |
| ASSETS | X-RawNode-SDSPA-Assets |
| REGIONS | X-RawNode-SDSPA-Regions |
| MORPH | X-RawNode-SDSPA-Morph |
| PRESERVE_SCROLL | X-RawNode-SDSPA-Preserve-Scroll |
| TITLE | X-RawNode-SDSPA-Title |
| TITLE_STRATEGY | X-RawNode-SDSPA-Title-Strategy |
| URL | X-RawNode-SDSPA-URL |
| TRACE | X-RawNode-SDSPA-Trace |
| CACHE | X-RawNode-SDSPA-Cache |
| RESPONSE | X-RawNode-SDSPA-Response |
| ERROR | X-RawNode-SDSPA-Error |

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Protocol, Page Descriptor, Headers, Build Identity, and Error Model describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Configuration and Compatibility Profiles](/docs/1.x/sdspa/production/configuration)
- [Security, CSP, Asset Validation, and Module Validation](/docs/1.x/sdspa/production/security)
- [Performance, Observability, Testing, and Deployment](/docs/1.x/sdspa/production/operations)

## Source authority

- `src/sdspa/core/constants.js`
- `src/sdspa/contracts/SdspaPageDescriptor.js`
- `src/sdspa/protocol`
- `resources/assets/js/sdspa/protocol/ResponseParser.js`
