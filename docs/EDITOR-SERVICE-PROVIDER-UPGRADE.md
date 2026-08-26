# RawNode Editor Foundation Provider — Enterprise Upgrade

## Purpose

This upgrade replaces the current `src/foundation/providers/EditorServiceProvider.js` with a lifecycle-safe, configuration-strict, observable framework integration for the existing RawNode Editor module.

It does **not** replace the Editor domain module. The Editor module remains the owner of the engine, schema, repositories, HTTP routes, realtime bridge, history, outbox, renderers, security policy, and document APIs. The Foundation provider owns framework composition: configuration normalization, dependency reconciliation, boot/readiness policy, rollback, diagnostics, console registration, and shutdown.

No external package is introduced. The implementation uses primitive Node.js, modern ESM, existing RawNode Foundation APIs, and the current `#editor` package alias.

## What changed

| Area | Previous behavior | Enterprise behavior |
|---|---|---|
| Provider lifecycle | Boolean-style registered/booted state | Explicit state machine with bounded transition history |
| Concurrent boot | Multiple callers could overlap | One single-flight boot promise |
| Failed boot | Side effects could remain active when fail-fast was disabled | Partial Editor boot is rolled back before returning or throwing |
| Shutdown | Early boot failure could skip cleanup | Idempotent, retryable, best-effort teardown |
| Configuration | Invalid boolean environment values silently fell back | Invalid booleans, integers, byte sizes, and durations are diagnostics and strict-profile errors |
| Profile handling | `enterprise` was not a core Editor profile | `enterprise` is accepted as a compatibility alias and normalized to `production` |
| Config drift | Configuration could mutate between register and boot | SHA-256 configuration fingerprint and `ignore`, `warn`, or `error` drift policy |
| Persistence detection | Any one custom repository could incorrectly disable RawMongo requirements | Document, history, and outbox storage are planned independently |
| RawMongo binding | Candidate names differed between reconciliation and dependency checks | `editor.rawmongo`, `Mongo`, `mongo`, `rawmongo`, and facade bindings use one coherent path |
| Registration side effects | Active Mongo managers could be resolved during registration | Registration performs passive facade discovery; active manager resolution is deferred to boot |
| Health | One broad health result | Separate startup, readiness, and liveness contracts |
| Health concurrency | One shared in-flight result could leak across different policies | Health requests are coalesced by required checks, phase, degradation policy, and background mode |
| Dependency health | Presence-only checks | Optional bounded runtime `health()` probes for Mongo, events, router, cache, and authorization |
| Background services | Realtime/worker checks could conflict with finite CLI invocations | Background-only checks are excluded when the invocation cannot start background work |
| Render helpers | Foundation wrappers called the real engine with an incompatible signature | Helpers use `render(document, format, options)` and actual Editor methods |
| Console | Only module-level commands | Adds provider doctor, health, and redacted config commands |
| Diagnostics | Limited provider snapshot | State transitions, storage plan, drift, dependencies, health attempts, rollback, invocation, and node identity |

## Lifecycle model

```text
new
 └─ registering
     ├─ disabled ────────────────┐
     ├─ registered              │
     │   └─ booting             │
     │       ├─ ready           │
     │       ├─ degraded        │
     │       └─ rolling-back    │
     │            └─ failed     │
     └─ failed                  │
                                ▼
                         closing
                         ├─ closed
                         └─ close-failed ── retry close
```

Every transition is validated. Illegal lifecycle movement fails closed with `EDITOR_PROVIDER_STATE_TRANSITION_INVALID`.

## Boot phases

```text
1. Verify configuration fingerprint
2. Reconcile the active RawMongo facade
3. Validate mandatory framework dependencies
4. Prepare Mongo and eagerly resolve the Editor engine/schema
5. Run preflight health without background-only checks
6. Boot the existing Editor module provider
7. Run post-boot readiness with realtime/worker checks when authorized
8. Publish metrics, lifecycle events, diagnostics, and boot report
```

A failure after phase 5 triggers module teardown and removal of any process-global helper before the provider reaches `failed`.

## Health contracts

### Startup

`editor.startup` answers whether the configured Editor provider completed startup. It is suitable for startup orchestration and deployment diagnostics.

### Readiness

`editor.readiness` performs the configured health policy and determines whether the process should receive Editor traffic. It can include:

- provider state
- configuration drift
- dependency graph
- RawMongo
- document repository
- history
- outbox
- compiled schema
- events
- HTTP router
- realtime bridge/server
- cache
- authorization integration
- outbox worker

### Liveness

`editor.liveness` answers whether the provider process is alive. A failed Editor boot may remain live so the orchestrator can expose diagnostics; a closed or close-failed provider is not live.

## Added bindings

The existing Editor bindings remain intact. The Foundation provider adds or strengthens:

```text
editor.provider
editor.runtime
editor.settings
editor.config.fingerprint
editor.startup
editor.readiness
editor.liveness
editor.health
editor.ready
editor.capabilities
editor.dependencies
editor.boot.report
editor.inspect
editor.diagnostics
editor.metrics.snapshot
editor.prometheus
editor.actions
editor.errors
```

Compatibility aliases remain available:

```text
editor.engine           -> editor
editor.service          -> editor.runtime
content.editor          -> editor
content.editor.manager  -> editor.manager
editor.health.startup   -> editor.startup
editor.health.readiness -> editor.readiness
editor.health.liveness  -> editor.liveness
```

## Provider console commands

```bash
node raw editor:provider:doctor
node raw editor:provider:health
node raw editor:provider:health --full
node raw editor:provider:config
node raw editor:provider:config --dependencies
```

These commands are tagged as `console.command` and do not replace existing Editor document, history, restore, import, export, or inspection commands.

## Environment policy

The supplied `.env.d/42-editor-pwa.env` activates a coherent production contract:

- canonical `production` Editor profile
- deny-by-default authorization and mandatory authentication
- mandatory RawMongo, Events, Router, WebSocket, Cache, Authorization, and Worker integration
- atomic persistence without non-transactional fallback
- required history, outbox, schema compilation, realtime membership, audit, and observability
- boot rollback and config-drift failure
- explicit boot, health, dependency, and shutdown deadlines
- request size large enough to carry the configured maximum document
- optional tenancy block left disabled until request and WebSocket identity middleware can guarantee tenant context

The environment file was normalized through the actual current Editor configuration implementation with zero errors and zero warnings.

## Installation — Anchor & Payload protocol

### Change 1: Foundation provider

**File**: `src/foundation/providers/EditorServiceProvider.js`

**Anchor**: Locate this exact block:

```js
'use strict';

// src/foundation/providers/EditorServiceProvider.js
//
// Framework-level integration for RawNode Editor Enterprise.
```

**Action**: Replace the entire file with:

**Payload**: `src/foundation/providers/EditorServiceProvider.js` from this upgrade package.

No package export change is required because the provider remains at its canonical path and continues importing the existing `#editor` alias.

### Change 2: Editor/PWA environment layer

**File**: `.env.d/42-editor-pwa.env`

**Anchor**: Locate this exact block:

```dotenv
# =============================================================================
# RawNode Editor Provider health/readiness settings
# =============================================================================
```

**Action**: Replace the Editor section, from that heading through the end of the existing Editor controls, with:

**Payload**: `.env.d/42-editor-pwa.env` from this upgrade package. The PWA values are retained at the top of the supplied file.

### Change 3: Integration regression test

**File**: `tests/integration/EditorServiceProvider.enterprise.test.js`

**Anchor**: Locate this exact directory:

```text
tests/integration/
```

**Action**: Insert into it:

**Payload**: `tests/integration/EditorServiceProvider.enterprise.test.js` from this upgrade package.

## Deployment order

1. Ensure MongoServiceProvider, Events, Router, WebSocket, Cache, and Auth/Access providers are registered before Editor boot.
2. Apply the enterprise Editor migration and verify its indexes.
3. Replace the Foundation provider and environment section.
4. Run the integration test and `node --check`.
5. Run `node raw editor:provider:config --dependencies`.
6. Run `node raw editor:provider:doctor` in the target environment.
7. Start the application with the canonical `node raw serve` command so background startup is authorized.
8. Route readiness traffic to `editor.readiness`; use `editor.liveness` for process liveness.
9. Observe outbox backlog, health retries, rollback state, cache status, and realtime attachment during the first deployment.

## Rollback

The included installer writes replaced files to:

```text
.rawnode/backups/editor-provider-enterprise/<timestamp>/
```

Restore the provider and environment file from that directory, then restart the application. The upgrade makes no schema-destructive change and preserves the current Editor public APIs.

## Validation evidence

The packaged release gate currently records **59/59 passing Node test records** across:

- 19 focused provider contract records, including overall boot deadline and rollback behavior
- 2 real current Editor integration records
- 2 actual RawNode `ServiceContainer` records under `v1` and `production` profiles
- 2 merge-ready project integration records
- 34 selected current Editor regressions covering concurrency, HTTP, realtime, security, compatibility, offline state, and testing utilities

It also verifies:

- provider and test syntax
- enterprise environment normalization with zero errors and zero warnings
- zero unapproved external imports
- no synchronous filesystem/process APIs in the provider hot path
- no native WebSocket construction in the provider
- installer dry-run, atomic replacement, exact payload installation, backup retention, receipt creation, and post-apply syntax

The complete extracted Editor suite separately reports 35 passing and 3 failing records. Those three source-bundle baseline failures are not introduced by this provider change: a missing installer artifact, missing declaration files in the uploaded full-code bundle, and a module-provider-only RawMongo ownership expectation. They remain visible in the release evidence rather than being hidden or incorrectly counted as provider regressions.
