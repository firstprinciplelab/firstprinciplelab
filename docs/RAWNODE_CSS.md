# RawNode CSS Fabric Enterprise v4.0.0

## Purpose

RawNode CSS is RawNode's canonical styling compiler, reactive styling runtime, design-system platform, CSS lifecycle engine, observability system, developer Studio, production optimizer, and distributed visual control plane.

Version 4 does not replace the v1-v3 compiler or public styling APIs. It adds a semantic layer above the canonical compiler so visual state can be identified, diffed, signed, reconciled, versioned, federated, delivered selectively, tested, collaborated on, and rolled out safely.

The core rule remains:

> Native CSS is the rendering language. RawNode adds identity, orchestration, lifecycle, security, evidence, and developer tooling around it.

No external runtime dependency is introduced.

---

## Architecture

```text
RawNode View / Live / SDSPA / Reactive / DOMX
                     │
                     ▼
               style intent
                     │
                     ▼
          canonical RawNode compiler
                     │
       ┌─────────────┴─────────────┐
       │                           │
 compiled native CSS          Style IR
       │                           │
 SSR / CSSOM / chunks       stable semantic nodes
       │                           │
       └─────────────┬─────────────┘
                     ▼
             provenance graph
                     │
       ┌─────────────┼─────────────────────────┐
       │             │                         │
     patches       DesignOps               federation
       │             │                         │
 reconciliation   releases              contracts/chunks
       │             │                         │
       └─────────────┼─────────────────────────┘
                     ▼
          differential delivery plane
                     │
        browser Style IR / CSSOM graph
                     │
       ┌─────────────┼─────────────────────────┐
       │             │                         │
   visual tests   collaboration           telemetry
       │             │                         │
       └─────────────┼─────────────────────────┘
                     ▼
       deterministic optimization candidate
                     │
              canary or rollback
```

### Ownership boundaries

RawNode CSS does not claim rendering authority from View, morph authority from Live, or navigation authority from SDSPA.

- **View** owns template compilation and server rendering.
- **Live** owns component actions, state, and DOM morphing.
- **SDSPA** owns broad page navigation and page activation.
- **RawNode CSS** owns style compilation, style identity, style dependencies, visual state transitions, and CSS delivery.

Integrations attach only through explicit lifecycle hooks and capability bindings.

---

## Server directory domains

```text
src/css/
├── core/            canonical scanner, scoper, compiler, worker pool
├── design/          tokens, themes, recipes, atomic CSS, authoring
├── graph/           ownership and dependency graph
├── analysis/        cascade, specificity, coverage, profile reports
├── build/           prewarm, optimize, hash, write artifacts
├── ssr/             collector, critical planner, stream manager
├── manifest/        deployment manifest compiler and verifier
├── distribution/    persistent and realtime theme distribution
├── hot/             native development CSS watcher
├── intelligence/    Style IR, diff, invalidation, query, provenance
├── protocol/        patch envelopes, signatures, validation, journal
├── designops/       versions, branches, approvals, rollout, rollback
├── federation/      application contracts and capability negotiation
├── delivery/        route/component/tenant/theme differential planning
├── continuity/      visual transactions and recovery
├── adaptive/        semantic adaptation planners and recipes
├── quality/         visual contracts and accessibility policies
├── collaboration/   sessions, operations, presence, reviews, time travel
├── optimization/    telemetry, topology candidates, canary lifecycle
├── studio/          server-side inspection/control-plane services
└── console/         RawNode Console commands
```

Browser-side counterparts live under:

```text
resources/assets/js/rawnode-css-reactive/
```

The browser entry is exposed through `#rawnode-css`. Existing `#css` imports remain mapped to the original RawNode Reactive CSS primitive.

---

# Style Intelligence Kernel

## Stable Style IR

Style IR is the canonical semantic representation of a compiled stylesheet. It records:

- stylesheet identity
- owner and source metadata
- content hash and revision
- at-rule ancestry
- rule identity
- selector identity
- declaration identity
- property/value/importance
- token references
- dependencies and dependents
- provenance metadata

Style identities are deterministic. Recompiling equivalent input with equivalent semantic context yields equivalent identities.

```js
const css = app.css();

css.global('account', `
  .account-card {
    padding: 1rem;
    color: var(--rn-color-text);
  }
`, {
  owner: 'view:account',
  dependencies: ['token:color.text'],
});

const document = css.intelligence.document('account');
console.log(document.snapshot());
```

## Incremental compilation

`StyleIntelligenceManager` wraps the canonical compiler:

```text
source
  → canonical compile
  → Style IR registration
  → diff against previous revision
  → invalidation plan
  → minimal patch plan
```

It never bypasses the canonical compiler's security, scoping, compatibility, or hash contracts.

## Style query engine

```js
css.intelligence.query({
  kind: 'declaration',
  property: 'background-color',
  owner: 'view:dashboard',
});

css.intelligence.explain('dashboard');
css.intelligence.trace('declaration:...');
css.intelligence.invalidate({ token: 'color.brand' });
```

Queries and invalidations have configured maximum-result ceilings.

---

# Style Patch Protocol

## Envelope

A `StylePatchEnvelope` contains:

```text
schema/protocol version
patch identity
application and namespace
tenant and theme scope
base revision
target revision
ordered operations
created/expiry timestamps
idempotency key
correlation ID
checksum
signing key ID
optional HMAC signature
metadata
```

## Operations

The protocol can represent semantic operations such as:

- stylesheet add/remove/replace
- rule add/remove/replace
- declaration set/remove
- token set/remove
- theme activation
- owner invalidation
- release application

The patch compiler selects granular operations while the diff remains below the configured replacement threshold. Larger or structurally risky changes become a deterministic sheet replacement.

## Delivery states

```text
notAdmitted
queued
received
validated
applying
applied
acknowledged
conflicted
rolledBack
outcomeUnknown
rejected
expired
```

The journal retains bounded records for inspection and replay protection.

## Signing

Production patches can be HMAC-signed with a purpose-separated secret. Validation checks:

- schema and protocol version
- operation count and byte ceilings
- application/tenant context
- expiration and clock skew
- base/target revisions
- checksum
- signature and key ID
- idempotency state

```env
CSS_PATCHES=true
CSS_PATCH_REQUIRE_SIGNATURE=true
CSS_PATCH_SIGNING_KEY=replace-with-purpose-separated-secret
CSS_PATCH_SIGNING_KEY_ID=css-production-2026-08
```

## Reconciliation

Patch reconciliation is transactional:

1. Validate the envelope.
2. Reject or reconcile a base-revision mismatch.
3. Deduplicate a previously committed idempotency key.
4. Snapshot the current target state.
5. Apply operations in order.
6. Commit the target revision.
7. Journal acknowledgement.
8. Restore the snapshot when any operation fails.

The default server reconciler supports canonical whole-sheet mutations directly. Granular declaration changes require an explicit target adapter because the server must not guess how an arbitrary external CSS store is structured.

---

# DesignOps

## Repository model

```text
DesignSystemRepository
├── branches
├── immutable versions
├── semantic change sets
└── current branch heads

DesignSystemReleaseManager
├── policy evaluation
├── compatibility report
├── token migration plan
├── approval workflow
├── release candidates
├── tenant canaries
├── promotion
├── rollback
└── audit trail
```

## Versioning

```js
const branch = css.designOps.branch('brand-refresh', { from: 'main' });

const commit = await css.designOps.commit(document, {
  branch: branch.name,
  author: 'design-platform',
  message: 'Refresh brand palette',
});

const changeSet = css.designOps.diff(previousVersionId, commit.version.id);
```

Versions are immutable, content-addressed snapshots. Change sets classify additions, removals, and mutations across tokens, themes, recipes, metadata, and schema contracts.

## Compatibility and migration

The compatibility analyzer detects potentially breaking changes such as:

- removed required token
- changed token category
- removed recipe or variant
- changed theme inheritance
- incompatible schema contract

The migration planner can produce token rename/default/replacement work before release policy allows promotion.

## Approval and release lifecycle

```text
draft
  → policyChecked
  → awaitingApproval
  → approved
  → canary
  → released
  → rolledBack
```

Release policy can require:

- compatibility success
- a migration plan
- minimum approval count
- permitted environments
- required actor roles
- visual contract success
- valid signature or patch protocol

## Tenant canary rollout

Tenant rollout records carry release identity, version, percentage, selected tenants, per-tenant state, result, timestamps, and rollback evidence.

A rollout is bounded by maximum concurrent and total rollout limits. Callers provide application-specific `apply` and `rollback` functions; RawNode CSS does not guess how tenant identity maps to the surrounding application.

---

# CSS Federation

## Federation manifest

A federated application can describe:

- application identity and version
- capabilities
- visual namespaces
- cascade layers
- exported and required tokens
- recipes or component contracts
- chunks and hashes
- integrity metadata
- dependencies

```js
css.federation.register({
  application: 'editor',
  version: '2.3.0',
  capabilities: ['layers', 'tokens', 'container-queries'],
  sharedTokens: {
    'color.brand': '#635bff',
  },
  contracts: [{
    id: 'editor-public',
    namespace: 'editor',
    requiredTokens: {
      'color.brand': 'color',
    },
    exportedTokens: {
      'editor.canvas': 'color',
    },
  }],
  chunks: [{
    id: 'editor-core',
    hash: '...',
    bytes: 20480,
    href: '/build/editor-core.css',
  }],
});
```

## Negotiation

Negotiation reports separately on:

- semantic version compatibility
- required and optional capabilities
- token contract compatibility
- namespace allocation
- content chunks to fetch or reuse

A failed report does not activate remote styles.

## Collision prevention

`CssNamespaceAllocator` records namespace ownership. A conflicting application claim fails registration and removes the partially registered manifest, so the federation registry cannot remain half-mutated.

---

# Differential Delivery

## Dimensions

A stylesheet can participate in delivery through:

- global ownership
- route
- component
- tenant
- theme
- capability requirements
- explicit selection
- critical classification

```js
css.global('reports', source, {
  route: '/reports',
  components: ['report-grid'],
  tenant: 'enterprise',
  theme: 'dark',
  capabilities: ['grid', 'container-queries'],
  href: '/build/reports.hash.css',
});
```

The planner accepts singular and plural context forms and cached IDs or hashes.

## Plan result

```text
inline       critical uncached chunks eligible for inline output
fetch        uncached chunks requiring transfer
cached       already-present chunks
denied       chunks missing required capabilities
omitted      registered sheets irrelevant to the context
hints        Early Hint / Link values
bytes        selected transfer bytes
omittedBytes bytes avoided by differential selection
```

## Early hints and prefetch

`CssEarlyHintPlanner` creates preload hints only for fetchable href-backed chunks. `CssPrefetchPlanner` builds a bounded navigation edge graph from observed transitions and recommends likely next-route chunks.

## Edge cache

`CssEdgeCache` is an in-process bounded byte-and-entry cache with TTL. It is a control-plane primitive, not a replacement for a CDN or reverse-proxy cache.

---

# Visual Continuity

## Transition graph

```js
css.continuity.define({
  id: 'list-detail',
  from: 'projects',
  to: 'project',
  sharedElements: ['project-title'],
  leave: [{ type: 'fade', durationMs: 100 }],
  enter: [{ type: 'slide', durationMs: 180 }],
  interruption: 'reverse',
  reducedMotion: 'instant',
});
```

Definitions become directed edges in `VisualTransitionGraph`.

## Transaction phases

```text
created
capturing
leaving
committing
reconciling
entering
committed
```

Failure paths include:

```text
interrupted
reversed
recovering
rolledBack
failed
```

A transaction can capture visual state, focus, scroll, geometry, and shared-element metadata. Callers provide DOM commit and animation adapters. The manager owns the lifecycle state machine and recovery policy.

## SDSPA and Live

- SDSPA leave transitions can register through the asynchronous `waitUntil()` navigation lifecycle before DOM commit.
- SDSPA enter transitions run during page activation.
- Live transitions run after the canonical post-morph update event.
- Neither integration becomes a competing navigation or DOM authority.

---

# Semantic Adaptive Design

## Adaptive context

```text
viewport
container
locale
direction
density
application mode
accessibility preferences
resource/network budget
```

## Rule evaluation

Conditions support:

- exact values
- arrays of accepted values
- minimum/maximum numeric bounds
- `in` / `notIn`
- regular-expression match
- nested context paths

```js
css.adaptive.define({
  id: 'commerce-card',
  default: {
    classes: ['commerce-card'],
  },
  rules: [
    {
      when: { mode: 'pos' },
      output: {
        attributes: { 'data-input-mode': 'touch' },
        tokens: { 'size.target': '48px' },
      },
    },
    {
      when: { 'container.width': { max: 480 } },
      output: {
        classes: ['commerce-card--stacked'],
      },
    },
  ],
});
```

## Environment planners

The final result merges adaptive recipe output with:

- `ContentDensityPlanner`
- `LocaleLayoutPlanner`
- `AccessibilityPreferenceResolver`
- `ResourceBudgetResolver`
- `AdaptiveTokenResolver`

Explicit density remains authoritative unless the caller asks the density planner to infer one.

---

# Executable Visual Contracts

## Contract

```js
css.registerVisualContract({
  id: 'dialog',
  target: '[role="dialog"]',
  assertions: [
    { type: 'computed.equals', property: 'position', value: 'fixed' },
    { type: 'layout.range', path: 'width', min: 280, max: 960 },
    { type: 'layout.no-overflow' },
    { type: 'focus.visible', minimumWidth: 2 },
    { type: 'motion.policy', maximumDurationMs: 300 },
    { type: 'budget', maximums: { rules: 500, bytes: 65536 } },
  ],
  matrix: {
    theme: ['light', 'dark'],
    viewport: [320, 768, 1440],
    locale: ['en', 'fr'],
  },
});
```

## Evidence

Browser runtimes can collect:

- computed styles
- bounding rectangles
- scroll and overflow geometry
- focus styles
- motion styles
- token resolutions
- theme values
- runtime metrics
- foreground/background colors

The server runner returns every assertion, actual/expected values, failures, blocking failures, and a summary.

## Built-in quality analyzers

- contrast
- focus visibility
- motion policy
- theme completeness
- style budgets
- computed-style equality and pattern matching
- layout range and overflow
- responsive matrix expansion
- structured CSS regression comparison

## Accessibility policy

`AccessibilityPolicyEngine` composes quality analyzers into a single report. It is not a substitute for full manual accessibility review, but it provides deterministic release gates for the visual contracts RawNode CSS can observe.

---

# Collaboration

## Session model

A design session owns:

- initial document
- current document
- actor set
- ordered operations
- conflict records
- presence leases
- comments
- reviews
- time-travel snapshots

## Operations

Supported operation primitives include structured set/delete/merge actions over safe document paths. Operations carry actor, clock, timestamp, identity, and optional base revision.

Conflicts are resolved deterministically by the configured conflict resolver rather than arbitrary arrival order.

## Time travel

```js
const session = css.collaboration.createSession({ document });

css.collaboration.apply(session.id, operationA);
css.collaboration.apply(session.id, operationB);

const beforeB = css.collaboration.stateAt(session.id, 1);
```

Time travel rebuilds state from the initial document plus the bounded operation log.

## Transport integration

Browser collaboration clients can attach to RawNode WS/Live/Event transports. Server collaboration management remains transport-neutral so it can be embedded without starting listeners during provider registration.

---

# Continuous Optimization

## Telemetry

The telemetry ingestor accepts bounded samples containing fields such as:

- route
- selected sheets/chunks
- used sheets/rules
- transfer bytes
- latency
- style recalculation duration
- long tasks
- layout shifts
- errors
- tenant/theme/capability context

## Topology candidate

`CssBundleTopologyPlanner` aggregates co-use and route evidence into a deterministic topology candidate. A candidate is immutable and content-addressed.

## Validation and canary lifecycle

```text
candidate
  → static policy validation
  → optional visual contracts
  → active canary
  → observed comparison
  → promoted or rolled back
```

The optimizer does not silently rewrite production. Promotion requires an explicit call and policy-compliant evidence.

---

# Studio

`CssIntelligenceStudioManager` composes inspectors for:

- Style IR and provenance
- cascade provenance
- layout constraints
- token canvas
- responsive matrix
- federation health
- differential delivery plans
- DesignOps releases
- collaboration sessions
- patch journal
- optimization candidates and canaries

Browser custom elements include:

```text
<rawnode-css-studio>
<rawnode-css-visual-overlay>
<rawnode-css-token-canvas>
<rawnode-css-responsive-matrix>
<rawnode-css-style-time-travel>
<rawnode-css-design-release>
<rawnode-css-intelligence-studio>
```

Studio defaults are disabled in production profiles unless explicitly enabled.

---

# Browser Runtime

## Import

```js
import cssRuntime, {
  css,
  BrowserStyleIR,
  StylePatchClient,
  StyleQueryClient,
  BrowserProvenanceGraph,
  BrowserAdaptiveContext,
  AdaptiveStateRuntime,
  AdaptiveRecipeRuntime,
  AdaptiveTokenRuntime,
  ContentDensityRuntime,
  VisualTransitionRuntime,
  DesignCollaborationClient,
  VisualContractRuntime,
  DifferentialCssClient,
} from '#rawnode-css';
```

## SSR safety

The module checks `globalThis.document` before creating DOM-dependent services. Importing the browser entry during server-side module discovery does not require a DOM.

## Browser patch client

The patch client:

- validates incoming envelope shape
- enqueues with item and byte ceilings
- deduplicates idempotency keys
- compares base revision
- applies supported CSSOM/style-registry operations
- restores prior style text on failure
- tracks local revisions
- exposes status/snapshot data

## Browser Style IR

`BrowserStyleIR` reflects the active RawNode `StyleRegistry`, enabling local queries, provenance inspection, Studio selection, and reconciliation evidence without scanning every stylesheet repeatedly.

## Differential client

The client resolves a delivery manifest, skips cached content hashes, loads missing chunks, attaches integrity metadata when provided, and records applied chunks. It does not execute arbitrary inline script content.

---

# Configuration Profiles

## compat

Compatibility-first behavior. Existing v1-v3 applications continue to work without patch signing, manifests, or Studio requirements.

## enterprise

Enables control-plane services and observability with safe defaults while avoiding fail-closed requirements that would break development environments.

## production

Strengthens limits, minification, worker compilation, federation strictness, visual-contract failure policy, registry freezing, and disables collaborative/visual development tools by default.

## strict

Intended for deployments that explicitly configure all required integrity inputs. It can require manifest verification and signed patch/release artifacts.

---

# Non-blocking and bounded execution

RawNode CSS v4 keeps expensive or unbounded work out of request hot paths:

- filesystem discovery occurs during explicit prewarm/build operations
- large canonical compilation can use a bounded `worker_threads` pool
- CSS streaming waits for `drain`
- browser coverage is cooperative
- browser style writes are coalesced by scheduler
- patch queues have item/byte ceilings
- telemetry is bounded
- responsive matrices have maximum cases
- collaboration sessions/actors/comments are bounded
- graph queries and invalidations are bounded
- cache and journal retention are bounded
- no provider starts a listener during registration

---

# Security model

## Path confinement

Installer, build, authoring, hot reload, prewarm, and command file inputs resolve against the application root. Realpath checks prevent symlink escape where applicable.

## Prototype-safe data

Structured operations reject dangerous path keys and clone into safe plain data structures.

## Artifact integrity

- SHA-256 identities for compiled styles, manifests, versions, candidates, and chunks
- optional HMAC signatures for patches and theme/release distribution
- timing-safe signature comparison
- deterministic manifest validation
- revision checks before patch application
- exact rollback snapshots for installer changes

## CSS security

Production profiles can reject unsafe selectors, dangerous executable URL forms, and unrestricted global scope escape.

## Tenant isolation

Patch, release, rollout, delivery, and federation contexts carry explicit tenant/application/namespace metadata. Host applications remain responsible for resolving trusted tenant identity; RawNode CSS does not trust arbitrary browser headers by default.

---

# Console Surface

```text
css:doctor
css:manifest
css:tokens
css:themes
css:recipes
css:atomic
css:graph
css:analyze
css:critical
css:coverage
css:coverage:ingest
css:profile
css:profile:ingest
css:design
css:prewarm
css:build
css:studio:snapshot
css:metrics

css:intelligence:doctor
css:intelligence:query
css:intelligence:explain
css:patch:inspect
css:patch:publish
css:patch:journal

css:design:branch
css:design:commit
css:design:diff
css:design:release
css:design:approve
css:design:canary
css:design:promote
css:design:rollback

css:federation:doctor
css:federation:register
css:federation:negotiate
css:delivery:plan

css:transition:define
css:transition:graph
css:adaptive:define
css:adaptive:plan
css:visual:register
css:visual:test
css:visual:matrix
css:accessibility:check

css:collaboration:snapshot
css:optimize:ingest
css:optimize:candidate
css:optimize:canary
css:optimize:promote
css:optimize:rollback
```

---

# Deployment Workflow

Recommended production flow:

1. Register tokens, themes, recipes, scoped View styles, and application sheets.
2. Prewarm configured CSS roots.
3. Build the v4 deployment manifest.
4. Run design-system schema validation.
5. Run visual contracts across the bounded matrix.
6. Build content-hashed production CSS.
7. Verify the manifest and federation contracts.
8. Create a DesignOps release candidate.
9. Obtain required approvals.
10. Canary selected tenants.
11. Observe coverage, latency, recalculation, errors, and visual-contract evidence.
12. Promote or roll back.
13. Feed stable telemetry into an optimization candidate for the next release.

---

# Validation Commands

```bash
npm test
npm run check
npm run zero-deps
npm run bench
```

The package test suite includes compatibility tests from v1-v3 and v4 behavioral tests for Style IR, patches, DesignOps, federation, delivery, adaptive design, visual contracts, collaboration, continuous optimization, provider lifecycle, browser SSR import, workers, manifests, streaming backpressure, installer conflict safety, and rollback.

---

# Verified v4 Release Gate

The release package completed:

- 51/51 tests
- syntax validation for 240 JavaScript implementation files
- strict TypeScript declaration validation
- zero-dependency import validation
- fresh install/apply/rollback
- conflict refusal for locally modified managed files
- v3 upgrade recognition and byte-exact rollback
- browser SSR-safe import
- worker, streaming, patch, DesignOps, federation, delivery, adaptation, contract, collaboration, and optimizer behavior tests

The bundled benchmark is a repeatable local microbenchmark. It is intended to detect regressions, not to substitute for application-level load tests or browser profiling on target hardware.
