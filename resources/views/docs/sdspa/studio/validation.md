---
title: RawNode SDSPA — Validation, Linting, Manifests, Stories, Preview, and Snapshots
description: Validate definitions, lint contracts, compile manifests, preview pages, and maintain deterministic stories and snapshots
docPath: sdspa/studio/validation
docsSection: sdspa
tocDepth: 4
chapter: 45
group: studio-cli
keywords: validation, linting, manifest, stories, preview, snapshots
---

# Validation, Linting, Manifests, Stories, Preview, and Snapshots

Validation and analysis turn the definition graph into an inspectable production contract before requests reach users.

## In this chapter

- Validators cover applications, pages, layouts, regions, assets, modules, forms, integrations, and variables.
- Lint reports aggregate issues from definitions and analyzers.
- Stories and previews render deterministic states.
- Manifest build, verify, diff, and fingerprint commands support deployment gates.

## Canonical example

```bash
node raw sdspa:validate --all --strict --refresh
node raw sdspa:lint --refresh
node raw sdspa:manifest:build --write --refresh
node raw sdspa:manifest:verify --required
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Validation, Linting, Manifests, Stories, Preview, and Snapshots describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Custom Integrations and Integration Ownership](/docs/1.x/sdspa/integrations/custom)
- [SDSPA Studio — Registry, Discovery, and Definition Graph](/docs/1.x/sdspa/studio)
- [CLI, Generators, Recursive Generation, and Application Scaffolding](/docs/1.x/sdspa/studio/cli)
- [Configuration and Compatibility Profiles](/docs/1.x/sdspa/production/configuration)

## Source authority

- `src/sdspa/studio/validation`
- `src/sdspa/studio/compiler/SdspaManifestCompiler.js`
- `src/sdspa/studio/testing`
- `src/sdspa/studio/preview`
