---
title: RawNode SDSPA — Initial Request vs SDSPA Navigation
description: Compare full-document requests with intercepted SDSPA requests using the same server route
docPath: sdspa/fundamentals/requests-and-navigation
docsSection: sdspa
tocDepth: 4
chapter: 9
group: fundamentals
keywords: initial request, navigation, document
---

# Initial Request vs SDSPA Navigation

A direct request and an SDSPA navigation are different representations of the same destination. The route does not change; request negotiation changes the response representation.

## In this chapter

- Direct visits return a complete document and initial-page payload.
- Accepted SDSPA requests return JSON or an HTML envelope derived from the same page descriptor.
- The request detector recognizes canonical and legacy headers plus configured query keys.
- The response varies on SDSPA negotiation headers and `Accept`.

## Canonical example

```bash
curl -H 'X-RawNode-SDSPA: 1' \
     -H 'Accept: application/vnd.rawnode.sdspa+json' \
     http://localhost:3000/reports
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Initial Request vs SDSPA Navigation describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [The SDSPA Mental Model](/docs/1.x/sdspa/fundamentals/mental-model)
- [Ownership Model and Runtime Boundaries](/docs/1.x/sdspa/fundamentals/ownership)
- [Pages vs Views vs Routes vs Applications](/docs/1.x/sdspa/fundamentals/pages-views-routes-applications)
- [Layouts, Targets, and Shell Compatibility](/docs/1.x/sdspa/fundamentals/layouts-and-targets)

## Source authority

- `src/sdspa/core/constants.js`
- `src/sdspa/protocol/SdspaRequest.js`
- `src/sdspa/protocol/SdspaResponse.js`
- `src/sdspa/server/SdspaResponseBuilder.js`
