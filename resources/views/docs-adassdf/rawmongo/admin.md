---
title: RawMongo Admin
description: Administrative API, command surface, security, and enterprise operation for RawMongo.
section: rawmongo-admin
docPath: rawmongo/admin
category: RawMongo Admin
---

# RawMongo Admin

The RawMongo Admin section documents the administrative surface around RawMongo: command execution, configuration, security expectations, integration patterns, source-level audit notes, and enterprise adoption guidance.

Use this section when you are documenting behavior that is deeper than the normal RawMongo user-facing driver and ORM pages.

## Start here

<div class="docs-grid">

<div class="docs-card">

### Core Philosophy

Understand what the Admin layer is responsible for and what it intentionally does not own.

[Read Core Philosophy](/docs/rawmongo/admin/core-philosophy)

</div>

<div class="docs-card">

### Exhaustive API

Track the complete public and internal-facing API surface.

[Read Exhaustive API](/docs/rawmongo/admin/exhaustive-api)

</div>

<div class="docs-card">

### Security

Document administrative boundaries, command safety, authentication assumptions, and operational hardening.

[Read Security](/docs/rawmongo/admin/security)

</div>

<div class="docs-card">

### Contract Tests

Define the tests that lock Admin behavior across future RawMongo refactors.

[Read Contract Tests](/docs/rawmongo/admin/contract-tests)

</div>

</div>

## Admin documentation map

| Area | Purpose |
| --- | --- |
| Core Philosophy | Why this layer exists and how it should feel |
| Mental Model | How to reason about Admin in the RawMongo stack |
| Exhaustive API | Every relevant exported/admin-facing member |
| Configuration | Options, defaults, and runtime setup |
| Recipes | Practical usage patterns |
| Performance | Throughput, event-loop safety, and bottlenecks |
| Security | Command safety, access, and deployment considerations |
| Contract Tests | Behavior that must not regress |