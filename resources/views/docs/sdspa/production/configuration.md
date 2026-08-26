---
title: RawNode SDSPA — Configuration and Compatibility Profiles
description: Configure SDSPA and understand compat, enterprise, production, and strict profiles
docPath: sdspa/production/configuration
docsSection: sdspa
tocDepth: 4
chapter: 47
group: production
keywords: configuration, profiles, environment
---

# Configuration and Compatibility Profiles

Production behavior is controlled by the normalized SDSPA configuration plus the selected compatibility profile.

## In this chapter

- Profiles are `compat`, `enterprise`, `production`, and `strict`.
- Configuration covers view formats, protocol, head, navigation, history, scroll, focus, client, lifecycle, assets, prefetch, cache, security, diagnostics, metrics, trace, middleware, manifest, and limits.
- Environment values are parsed and bounded by the application config.
- Explicit application configuration overrides profile defaults.

## Canonical example

| Profile | Page discovery | Assets | Modules | Manifest |
| --- | --- | --- | --- | --- |
| compat | permissive | non-strict | non-strict | configuration |
| enterprise | permissive | strict | strict | non-strict default |
| production | non-permissive | strict | strict | strict |
| strict | non-permissive | strict + no classic/inline defaults | strict | strict |

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Configuration and Compatibility Profiles describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Validation, Linting, Manifests, Stories, Preview, and Snapshots](/docs/1.x/sdspa/studio/validation)
- [CLI, Generators, Recursive Generation, and Application Scaffolding](/docs/1.x/sdspa/studio/cli)
- [Security, CSP, Asset Validation, and Module Validation](/docs/1.x/sdspa/production/security)
- [Protocol, Page Descriptor, Headers, Build Identity, and Error Model](/docs/1.x/sdspa/production/protocol)

## Source authority

- `src/sdspa/compatibility/CompatibilityProfile.js`
- `src/sdspa/core/SdspaConfiguration.js`
- `config/sdspa.js`
