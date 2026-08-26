---
title: RawNode SDSPA — Custom Integrations and Integration Ownership
description: Define custom integration hooks, dependencies, activation, deactivation, and ownership boundaries
docPath: sdspa/integrations/custom
docsSection: sdspa
tocDepth: 4
chapter: 43
group: integrations
keywords: custom integration, ownership, lifecycle
---

# Custom Integrations and Integration Ownership

Custom integrations use the same prepare, activate, deactivate, and restore boundary as built-in integrations and must declare clear ownership.

## In this chapter

- Integration definitions identify runtime, owner, browser module, dependencies, hooks, required status, and metadata.
- Prepare work occurs before the old page leaves.
- Deactivate work occurs before DOM commit.
- Restore is used during rollback when a later phase fails.

## Canonical example

```js
import { SdspaIntegrationDefinition } from '#sdspa/studio/index.js';

export default class ChartsIntegration extends SdspaIntegrationDefinition {
  static id = 'charts';
  static runtime = 'charts';
  static owner = 'charts';
  static module = '/assets/js/integrations/charts.js';
  static activate = 'activate';
  static deactivate = 'deactivate';
  static required = false;
}
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Custom Integrations and Integration Ownership describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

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

- [Live Integration](/docs/1.x/sdspa/integrations/live)
- [Editor Integration](/docs/1.x/sdspa/integrations/editor)
- [SDSPA Studio — Registry, Discovery, and Definition Graph](/docs/1.x/sdspa/studio)
- [Validation, Linting, Manifests, Stories, Preview, and Snapshots](/docs/1.x/sdspa/studio/validation)

## Source authority

- `src/sdspa/studio/contracts/SdspaIntegrationDefinition.js`
- `resources/assets/js/sdspa/integrations/IntegrationManager.js`
