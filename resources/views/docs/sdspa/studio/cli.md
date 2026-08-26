---
title: RawNode SDSPA — CLI, Generators, Recursive Generation, and Application Scaffolding
description: Use finite Studio commands to generate namespaced pages, applications, layouts, modules, stories, and tests
docPath: sdspa/studio/cli
docsSection: sdspa
tocDepth: 4
chapter: 46
group: studio-cli
keywords: cli, generators, recursive generation, scaffolding
---

# CLI, Generators, Recursive Generation, and Application Scaffolding

The SDSPA CLI generates complete application graphs, explains recursive artifact paths, runs diagnostics, and performs manifest and preview operations without starting unrelated transports.

## In this chapter

- `make:sdspa-page` supports IDs, paths, views, titles, layouts, targets, formats, optional modules, stories, tests, dry runs, diffs, and force.
- Recursive names preserve namespaces through `SdspaArtifactPath`.
- Generator operations use atomic transactions and bounded paths.
- The command metadata uses `object-io`, finite process mode for generators, and denies listener/background startup.

## Canonical example

```bash
node raw make:sdspa-page RawMongo/Admin/QuickStart \
  --id="docs.rawmongo.admin.quick-start" \
  --path="/docs/1.x/rawmongo/admin/quick-start" \
  --view="docs.rawmongo.admin.quick-start" \
  --layout="layouts.docs" \
  --docs \
  --without-module \
  --all \
  --dry-run \
  --diff
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **CLI, Generators, Recursive Generation, and Application Scaffolding describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [SDSPA Studio — Registry, Discovery, and Definition Graph](/docs/1.x/sdspa/studio)
- [Validation, Linting, Manifests, Stories, Preview, and Snapshots](/docs/1.x/sdspa/studio/validation)
- [Configuration and Compatibility Profiles](/docs/1.x/sdspa/production/configuration)
- [Security, CSP, Asset Validation, and Module Validation](/docs/1.x/sdspa/production/security)

## Source authority

- `src/sdspa/studio/console/SdspaStudioCommands.js`
- `src/sdspa/studio/generation/SdspaArtifactPath.js`
- `src/sdspa/studio/generation/SdspaGenerator.js`
