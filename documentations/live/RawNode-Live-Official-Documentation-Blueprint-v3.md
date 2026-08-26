---
title: RawNode Live Official Documentation Blueprint v3
subtitle: Definitive Production and Enterprise Information Architecture
version: 3.0.0
status: proposed-canonical-blueprint
product: RawNode Live
source_authority: latest-uploaded-rawnode-live-source
source_freeze_date: 2026-08-13
supersedes: RawNode Live Official Documentation Master Plan v2.0.0
---

# RawNode Live Official Documentation Blueprint v3

## Definitive Production and Enterprise Information Architecture

## Executive Decision

The existing v2 plan is unusually strong. It already contains the correct documentation philosophy: progressive learning, explicit runtime ownership, source verification, evidence labels, production operations, Live Studio, browser validation, and a separation between public navigation and exhaustive coverage.

It should not be discarded.

It should, however, be revised before it becomes the canonical implementation authority. Several labels and guarantees in v2 are broader than the current source supports, and its documentation runtime needs stronger architectural boundaries to avoid repeating the configuration and route-validation failures already encountered while building the RawMongo documentation.

The v3 decision is:

```text
Preserve the v2 master plan as the strategic baseline.
Correct its source-level claims.
Reduce the public navigation to a compact set of stable hubs.
Move exhaustive coverage into a separate source-derived ledger.
Publish current, integration-dependent, experimental, and roadmap capabilities separately.
Keep large catalog and manifest data outside compiled application configuration.
Use side-effect-free route registration.
```

The final documentation should tell one continuous story:

> Begin with one small server-authoritative component. Progress naturally through typed props, explicit actions, forms, nested signed component trees, view formats, browser ownership, hybrid Reactive behavior, full-page SDSPA applications, protocol delivery and recovery, Redis-backed state, best-effort cluster fanout, Studio governance, and evidence-backed production operations.

---

# 1. Final Assessment of the v2 Plan

## 1.1 What is already correct

The following v2 decisions should remain canonical:

- documentation must separate coverage from navigation;
- the first experience must be a working Counter rather than an API inventory;
- the documentation must teach runtime ownership explicitly;
- Live, View, Reactive, SDSPA, and the physical transport must not be presented as competing owners;
- tutorials, concepts, how-to guides, reference pages, operations pages, and internals must be distinct page types;
- every advanced feature must declare its failure behavior and operational scope;
- Live Studio deserves its own manual;
- browser validation must be first-class;
- performance claims must carry reproducible evidence;
- complete examples should be centralized instead of copied inconsistently across pages;
- the public sidebar must remain approachable while the underlying coverage system remains exhaustive.

## 1.2 What must be corrected

The following items must change before publication.

### Delivery states

The current protocol exposes eleven delivery states, not the seven-state list carried over from RawMongo-style language:

```text
notAdmitted
queued
sent
written
possiblyExecuted
accepted
acknowledged
rejected
superseded
cancelled
outcomeUnknown
```

The official documentation must use these exact names.

The protocol contract is:

```text
delivery: at-least-once
execution: idempotent action identity with deduplicated canonical result
exactlyOnce: false
```

A timeout or disconnect must never be described as proof that an action did not execute.

### State terminology

Replace **Public State and Protected State** with:

```text
Serializable Component State and Server-Only Instance Data
```

RawNode Live has one serializable component state object. Server-only information should remain on ordinary instance fields and must not be silently projected into the browser. Public, protected, sensitive, immutable, modelable, and exposed classifications belong primarily to the typed-props system.

### Resume scope

The current `LiveResumeRegistry` is explicitly a bounded in-process registry. It restores a transient reconnect only when the record is still present in the same process. Missing, expired, or different-node records require rehydration.

Documentation must not describe current resume behavior as:

- durable;
- cluster-wide;
- cross-region;
- guaranteed across process restart;
- a substitute for application persistence.

### Redis state scope

The current Redis state store supports:

- `get()`;
- `put()`;
- compare-and-swap revisions;
- a Redis-backed lock;
- `destroy()`.

The current implementation does not apply the configured snapshot TTL to state keys and does not implement Redis history. TTL and history must therefore not be documented as current Redis guarantees until the source implements and tests them.

### Cluster scope

The current `LiveCluster` is a Redis Pub/Sub broadcast bridge with:

- node identity;
- a bounded in-process seen-ID set;
- best-effort duplicate suppression;
- cross-node room-event fanout.

It does not currently provide:

- durable delivery;
- global ordering;
- fencing;
- signed cluster envelopes;
- replay after Redis Pub/Sub loss;
- cluster-wide resume;
- durable operation status;
- distributed presence.

These belong in a clearly labeled roadmap or future enterprise-runtime section, not in current production guarantees.

### Room policy scope

Room authorization and process-local presence are current. The room definition also records `encrypted` and `rateLimit` metadata, but the current `LiveRoomPolicy` does not itself enforce message encryption or rate limiting. Documentation must separate policy metadata from enforcement supplied by other RawNode security, transport, admission, or middleware layers.

### Browser feature scope

The browser control plane is substantial and current, but several features require precise labels:

- keyed morphing is available when the RawNode DOM morph runtime is available; otherwise the adapter uses a simpler replacement path;
- multi-tab coordination performs leader election and operation claims through `BroadcastChannel` or storage events, but it does not currently multiplex all tabs over one shared physical socket;
- offline replay requires an explicit policy and idempotent operation identity;
- optimistic transactions are browser UI transactions, not database transactions;
- browser streams consume bounded patch operations, but a complete server-side stream producer remains an application or integration contract;
- uploads provide a browser upload manager and endpoint contract, while negotiation, storage, authorization, scanning, and finalization must be implemented by the application or a dedicated storage integration.

### Routes

The full-page documentation must cover the actual route matrix:

```text
Router.live(...)
Router.livePage(...)
Router.liveSpa(...)
Router.liveSdspa(...)
```

The documentation must explain which method owns initial HTTP rendering, which enables the Live page adapter, and which delegates broad navigation to SDSPA.

### Configuration profiles

The current Live configuration is extensive, but RawNode Live does not presently expose a canonical `compat`, `enterprise`, `production`, and `strict` compatibility-profile resolver comparable to some other RawNode modules.

Do not publish a **Live Compatibility Profiles** book as though such a public runtime API already exists. Use:

```text
Environment Modes
Production Defaults
Fail-Fast Policy
Recommended Configuration Presets
```

A future profile API may receive its own reference after it exists in source.

---

# 2. Canonical Runtime Ownership

The documentation must teach one stable ownership model.

```text
RawNode Live server runtime
    authoritative component state
    explicit server actions
    signed snapshots
    component trees
    state persistence coordination
    rooms and broadcasts
    protocol execution and canonical results

RawNode Live Browser Control Plane
    Live component discovery
    DOM ownership coordination
    component graph
    patch sequencing
    loading state
    browser commands
    optimistic presentation
    bounded offline journals
    multi-tab operation claims
    upload-task orchestration
    browser diagnostics and cleanup

RawNode View
    RNV compilation
    Markdown and docs compilation
    layouts and presentation
    front matter
    safe HTML
    view caches

RawNode Reactive
    local signals
    computed state
    local effects
    local directives
    browser-owned and high-frequency state

RawNode SDSPA
    document-level HTTP navigation
    history
    head reconciliation
    asset transactions
    page-module lifecycle
    scroll and focus restoration

RawSocketClient / RawNode WebSocket
    physical realtime connection
    frame transport
    acknowledgement correlation
    heartbeat and reconnect
    transport backpressure and queueing
```

The canonical sentence is:

> **Live owns truth. The Live Browser Control Plane owns Live DOM coordination. Reactive owns immediacy. View owns structure. SDSPA owns navigation. RawSocketClient owns transport.**

Every integration page must identify its owner and must never imply that Live creates a second:

- physical socket;
- broad browser router;
- reactive engine;
- Markdown parser;
- import-map authority;
- SDSPA page-module lifecycle.

---

# 3. Source and Claim Governance

## 3.1 Source freeze

Before page writing begins, freeze a canonical source revision that includes:

```text
latest RawNode Live server source
latest RawNode Live browser source
latest config/live.js
latest LiveServiceProvider
latest route implementation
latest Live Studio source and config
latest full-page Live adapter
latest package/import-map surfaces
latest tests, examples, commands, and type declarations
```

When a combined source bundle conflicts with a newer individually uploaded file, the documentation source manifest must record which file supersedes the older copy and why.

## 3.2 Public-surface classifications

Every documented symbol must be classified as one of:

| Classification | Meaning |
|---|---|
| `package-public` | Exported through a supported package entrypoint |
| `framework-service` | Registered through the container/provider contract |
| `application-helper` | Added to the application object by the provider |
| `browser-public` | Exposed through the supported browser runtime |
| `operational` | CLI, health, metrics, diagnostics, Studio, or deployment surface |
| `integration-dependent` | Live supplies one side of the contract; the application or another module must supply the other |
| `compatibility` | Preserved for existing applications but not preferred for new code |
| `experimental` | Implemented but not yet production-certified |
| `roadmap` | Designed or planned but not current behavior |
| `internal` | Contributor-facing implementation detail |

## 3.3 Evidence labels

Use evidence labels that cannot be mistaken for marketing:

| Label | Required evidence |
|---|---|
| `source-verified` | Current implementation and public path inspected |
| `unit-verified` | Current automated unit test passed |
| `integration-verified` | Real module integration test passed |
| `browser-verified` | Browser harness passed in the named browser |
| `redis-verified` | Real Redis integration passed |
| `multi-node-verified` | Two or more processes/nodes passed the declared scenario |
| `soak-verified` | Long-running memory/resource test passed |
| `production-validated` | Deployment-like validation with recorded environment and revision |
| `unverified-current` | Source exists, but the required execution evidence is absent |
| `roadmap` | Not a current implementation claim |

## 3.4 Guarantee-scope badges

Every reliability, state, room, offline, resume, or cluster page must declare one or more scopes:

```text
browser-local
single-tab
multi-tab-coordinated
single-connection
single-process
same-process-reconnect
multi-process-best-effort
multi-node-best-effort
durable
restart-safe
production-validated
```

A page may never inherit a stronger guarantee from the title of a book.

---

# 4. Documentation Products

RawNode Live should be published as related but distinct products.

```text
RawNode Live Documentation
│
├── Start Here
├── Progressive Tutorial
├── Core Handbook
├── Browser Platform Guide
├── Protocol, Delivery, and Recovery Guide
├── State and Realtime Guide
├── Security and Integration Guide
├── Live Studio Manual
├── Production Operations Manual
├── Cookbook
├── Complete Applications
├── Internal Architecture
└── Generated Reference
```

This prevents tutorials, conceptual explanations, operational runbooks, and exact signatures from competing inside one linear sidebar.

---

# 5. Compact Public Sidebar

The public sidebar should remain compact even when the complete catalog is large.

```text
RawNode Live
├── Introduction
├── Quick Start
├── Learn Live
├── Core Concepts
├── Components
├── Props, Actions & Forms
├── Trees & Composition
├── Views & Markdown
├── Browser Platform
├── Reactive Integration
├── Full-Page Live & SDSPA
├── Protocol & Delivery
├── State, Rooms & Cluster
├── Security & Integrations
├── Live Studio
├── Production
├── Cookbook & Applications
└── Reference
```

Each entry opens a focused book sidebar. The compact sidebar must not embed every page record, generated manifest, search entry, or coverage item.

---

# 6. Definitive Documentation Books

The recommended publication target is approximately **150–190 human-authored canonical pages**, plus generated reference pages. This is a guardrail, not a quota. Closely related material should remain on one well-structured page rather than being split solely to increase page count.

## Book 1 — Start Here

Purpose: produce a correct first result immediately.

1. RawNode Live
2. 60-Second Quick Start
3. Requirements and Installation
4. Provider, Browser Asset, and Import-Map Setup
5. Your First Counter
6. Your First Live Route and View
7. Run and Verify
8. What Happens When You Click
9. Project Conventions
10. Choose Your Next Learning Path

The first successful page should appear before deep architecture.

## Book 2 — Progressive Live Application Tutorial

Purpose: teach one evolving application instead of disconnected snippets.

1. Tutorial Overview and Final Architecture
2. Project Structure
3. Counter and Initial Rendering
4. Typed Props
5. Explicit Actions
6. Form State and Validation
7. Nested Component Trees
8. Persistent State
9. Rooms and Broadcasts
10. Hybrid Live and Reactive Interaction
11. Full-Page Live
12. SDSPA Navigation
13. Testing and Diagnostics
14. Production Deployment

The tutorial must maintain one source tree from beginning to end.

## Book 3 — Core Concepts and Runtime Ownership

1. RawNode Live Architecture
2. The Server-Authoritative Model
3. Runtime Ownership
4. Component, Connection, User, and Tenant Identity
5. State, Revisions, and Signed Snapshots
6. Initial HTTP Rendering and Progressive Enhancement
7. Transport, Protocol, Runtime, and Browser Boundaries
8. Execution, Delivery, and Canonical Results
9. Choosing Live, Reactive, View, and SDSPA
10. Current Guarantees and Deliberate Non-Guarantees

## Book 4 — Components, State, and Lifecycle

1. `LiveComponent`
2. Registration, Discovery, Naming, and Aliases
3. Component Identity and Stable Keys
4. Serializable State and Server-Only Instance Data
5. Mounting and Boot
6. Hydration and Restoration
7. Sync Allowlists and Model Synchronization
8. Rendering and `renderInner()`
9. Rendering Hooks
10. Dehydration and Snapshot Projection
11. Lifecycle Hook Ordering
12. Error and Exception Handling
13. Unmount, Dispose, and Destroy
14. Resource Ownership and Cleanup
15. Component Isolation Tests

Lifecycle diagrams must be generated from verified call sites, not from method names alone.

## Book 5 — Typed Props, Actions, Forms, and Application Data

1. Typed Props Overview
2. Types, Defaults, Coercion, Aliases, and Nullability
3. Sensitive, Exposed, Immutable, and Modelable Props
4. Prop Limits and Unknown-Prop Policies
5. Prop Reconciliation
6. `propsUpdating()` and `propsUpdated()`
7. Explicit Actions
8. `LiveActionDefinition`
9. Middleware, Validation, Auth, Ability, and Rate Metadata
10. Action Parameters and Payload Limits
11. Scheduler Ordering, Deadlines, and Cancellation
12. Loading and Acknowledgement UI
13. `LiveForm`
14. Built-In Form Rules and Error Bags
15. RawNode Validator Integration
16. Safe Model Synchronization and Persistence Boundaries
17. RawMongo Integration Patterns
18. Form and Action Security Checklist

RawMongo transactions belong in an integration recipe, not in the definition of core Live action semantics.

## Book 6 — Component Trees and Composition

1. Tree Architecture
2. Parent and Child Identity
3. Stable Child Keys
4. Typed Child Props
5. Parent-to-Child Reconciliation
6. Child-Local State Preservation
7. Child Actions
8. Targeted Child Patches
9. Reordering, Replacement, and Removal
10. Recursive Disposal
11. Communication, Events, and Composition Boundaries
12. Tree Limits, Diagnostics, and Testing

Slots or other composition forms must be labeled according to their verified current implementation status.

## Book 7 — Views and Rendering

1. Live View Architecture
2. RNV-Backed Components
3. Direct `renderInner()` Rendering
4. View Descriptors and the Format Registry
5. Markdown-Backed Live Views
6. Docs-Format Live Views
7. Trust Profiles and Front Matter
8. Embedded View and Live Components
9. View Data and State Authority
10. Page Modules and Import Maps
11. Caches, Errors, and Diagnostics
12. Choosing RNV, Markdown, or Docs

Canonical ownership statement:

> RawNode View compiles structure. RawNode Live owns interactive state and action-driven rerendering.

## Book 8 — Browser Control Plane

1. Browser Runtime Overview
2. Boot Sequence and Public API
3. Component Discovery and Scopes
4. Lifecycle Bus and Capability Registry
5. Ownership Registry
6. Component Graph
7. DOM State Preservation
8. Patch Sequencing
9. Morph Adapter and Conditional Keyed Reconciliation
10. Transitions
11. Safe Browser Commands
12. Loading State
13. Request Bundling
14. Stream Patch Consumption
15. Optimistic UI Transactions
16. Offline Policies and Idempotent Replay
17. Multi-Tab Leadership and Operation Claims
18. Upload Task Contract
19. Browser Diagnostics
20. Resource Cleanup and Memory Safety

The book must explicitly state which features are complete Live capabilities and which require an application endpoint or another RawNode module.

## Book 9 — RawNode Reactive and Hybrid UI

1. Live and Reactive Ownership
2. Server State vs Local State
3. Signals, Computed State, and Effects
4. Reactive-Owned Regions
5. Hybrid Regions
6. High-Frequency Local Interaction
7. Optimistic Local Presentation
8. Animation, Dragging, and Local Offline State
9. Lifecycle and Cleanup
10. Hybrid Kanban Tutorial

The documentation must reject both anti-patterns:

```text
using Live for every pointer movement
using Reactive as the authority for protected server state
```

## Book 10 — Full-Page Live and SDSPA

1. Full-Page Live Overview
2. Route Matrix: `live`, `livePage`, `liveSpa`, and `liveSdspa`
3. `LivePageRenderer`
4. Live Page Configuration
5. Full-Page and SDSPA Layouts
6. Complete Initial Server Rendering
7. Progressive Enhancement and `rawnode-live-page.js`
8. SDSPA Ownership, Page Targets, and Layout Targets
9. Assets, Import Maps, and Page Modules
10. Head, History, Scroll, Focus, and Announcements
11. Live Actions After SDSPA Navigation
12. Live Updates vs Document Navigation
13. Redirects, Errors, and Deep Links
14. Build and Import-Map Mismatch
15. Full-Page Application Validation

## Book 11 — Protocol, Delivery, Scheduling, and Recovery

1. Protocol Architecture
2. Protocol v3 and Supported Versions
3. Capability Negotiation
4. Packet Types and Envelopes
5. Tuple Compatibility
6. Operation IDs and Fingerprints
7. The Eleven Delivery States
8. At-Least-Once Delivery and Exactly-Once Non-Guarantee
9. The Operation Ledger
10. Canonical Result Replay
11. Per-Component Scheduling and Queue Limits
12. Deadlines and Cancellation
13. Status Reconciliation
14. `outcomeUnknown`
15. Reconnect Behavior
16. Same-Process Resume Tokens
17. Rehydration After Resume Miss
18. Protocol Errors and Compatibility Testing

The official delivery diagram is:

```text
notAdmitted
    ↓
queued
    ↓
sent
    ↓
written
    ↓
possiblyExecuted
    ├── accepted
    │      └── acknowledged
    ├── rejected
    ├── superseded
    ├── cancelled
    └── outcomeUnknown
```

The diagram is explanatory; actual transitions must be verified against the server and browser ledgers before publication.

## Book 12 — State, Rooms, Redis, and Clustering

1. State Ownership and Store Contract
2. Memory State Store
3. Redis State Store
4. Revisions and Compare-and-Swap
5. Locks and Conflict Handling
6. Current History Support
7. Persistence Keys and Scopes
8. Room Patterns and Authorization
9. Process-Local Presence
10. Signals and Broadcasts
11. Redis Pub/Sub Fanout
12. Best-Effort Cluster Deduplication
13. Degraded Redis Behavior
14. Cluster Capacity and Shutdown
15. Multi-Process Validation
16. Roadmap: Distributed Presence, Durable Delivery, Ordering, Fencing, and Cluster-Wide Resume

Every page must declare its guarantee scope. A roadmap page must not appear in current API reference or production checklists.

## Book 13 — Security and Framework Integration

### Security

1. Threat Model
2. Snapshot Signing and Key Rings
3. Component and Identity Binding
4. Explicit Action Exposure
5. Sync and Payload Safety
6. Prototype-Pollution Protection
7. Sensitive Props
8. Room Authorization
9. Tenant Isolation
10. Browser Command Security
11. CSRF, Cookies, Tokens, and Same-Origin Boundaries
12. CSP and Import-Map Security
13. Upload Security Contract
14. Security Failure Modes and Checklist

### Framework integration

15. `LiveServiceProvider`
16. Service Bindings and Application Helpers
17. RawNode View
18. RawNode WebSocket, TCP, and Unified
19. RawNode Reactive
20. RawNode SDSPA
21. Validator, RawMongo, Cache, Redis, and Events
22. Auth, Access, Session, Security, Logger, Monitor, and Console

Integration pages must say exactly which module owns enforcement.

## Book 14 — Live Studio and Developer Tooling

1. Live Studio Overview
2. Studio Architecture
3. Definition Contracts
4. Registry and Discovery
5. Component, Props, View, and Manifest Compilers
6. Validation and Linting
7. Security, Ownership, Action, Tree, and Dependency Analyzers
8. Stories and Previews
9. Scenarios and Snapshots
10. Generators and Presets
11. Manifest Build and Verification
12. Cluster, Delivery, Scheduler, Resume, and State Diagnostics
13. Browser Studio Inspectors
14. Studio Local Server and Authorization
15. Exact Command Families
16. CI and Production Manifest Policy

Exact command signatures should be generated from current command descriptors rather than manually duplicated.

## Book 15 — Production Operations

1. Production Readiness Checklist
2. Configuration and Environment Variables
3. Environment Modes, Defaults, and Fail-Fast Behavior
4. Secrets and Key Rotation
5. Provider and Transport Boot Ownership
6. Asset Publication and Manifest Verification
7. Liveness, Readiness, Health, and Diagnostics
8. Metrics, Logs, Traces, and Browser Diagnostics
9. Scheduler, Queue, State, Tree, and Browser Memory Budgets
10. Graceful Drain and Shutdown
11. Redis Failure Runbook
12. WebSocket, TCP, and Unified Failure Runbook
13. Resume and Rehydration Incidents
14. Cluster Fanout Incidents
15. Rolling Deployment
16. Rollback
17. Browser Certification
18. Performance, Capacity, and Soak Testing
19. Failure Injection
20. Release Validation

## Book 16 — Cookbook and Complete Applications

### Cookbook families

- components and state;
- props and actions;
- forms and validation;
- trees and composition;
- RNV, Markdown, and docs views;
- browser ownership and patches;
- Reactive hybrid patterns;
- full-page and SDSPA patterns;
- protocol and delivery recovery;
- rooms and broadcasts;
- Redis state and cluster fanout;
- security and tenancy;
- testing and diagnostics;
- deployment and incident recovery.

### Canonical applications

#### Application A — Live Essentials

A beginner application proving:

```text
Counter
Todo list
validated contact form
RNV view
basic tests
```

#### Application B — Component Workshop

An intermediate application proving:

```text
typed props
nested signed trees
parent/child reconciliation
Markdown-backed views
stories and snapshots
```

#### Application C — Hybrid Collaboration Board

An advanced browser application proving:

```text
Live authority
Reactive local interaction
ownership-aware patches
optimistic UI
bounded offline replay
multi-tab operation claims
stream patch consumption
```

#### Application D — Enterprise Operations Workspace

An enterprise application proving:

```text
tenant-aware actions
RawMongo persistence
Redis state
rooms and best-effort cluster fanout
full-page SDSPA
Live Studio manifests
diagnostics
failure recovery
rolling deployment
```

The enterprise application must not claim distributed guarantees that have not passed multi-node validation.

## Book 17 — Internal Architecture and Generated Reference

### Internal architecture

1. Server Runtime Internals
2. Protocol Router and Connection Internals
3. Component and Tree Internals
4. Props Resolver Internals
5. Operation Ledger and Scheduler Internals
6. View Runtime Internals
7. Browser Control Plane Internals
8. Patch and Ownership Internals
9. Resume, State, and Cluster Internals
10. Studio Internals
11. Extension Contracts
12. Compatibility and Deprecation Internals

### Generated reference

Generate exact reference for:

```text
package exports
public subpaths
service bindings
application helpers
component hooks
typed-prop builders
action definitions
form methods
view descriptors
route methods
configuration keys
environment variables
protocol versions
capabilities
packet types
delivery states
events
error codes
metrics
health and diagnostic shapes
console commands
browser exports and globals
browser command names
directives and modifiers
type declarations
compatibility surfaces
deprecations
```

Generated reference is exact and source-derived. Human-authored guides explain meaning and correct usage.

---

# 7. Required Page Anatomy

Every behavioral guide should normally contain:

1. **What it is**
2. **When to use it**
3. **Runtime owner**
4. **Public-surface classification**
5. **Guarantee scope**
6. **Requirements and integrations**
7. **Smallest correct example**
8. **Execution or lifecycle flow**
9. **Inputs, options, and result shape**
10. **Failure and delivery behavior**
11. **Security considerations**
12. **Production considerations**
13. **Testing and evidence**
14. **Current limitations**
15. **Related pages and reference**

Every integration-dependent page must also include:

```text
RawNode Live provides
Application or integration must provide
Failure behavior when dependency is absent
How to test the complete contract
```

---

# 8. Canonical Page Metadata

Each catalog record should contain stable metadata similar to:

```js
{
  id: 'live-delivery-outcome-unknown',
  slug: 'outcome-unknown',
  docPath: 'live/protocol/outcome-unknown',
  book: 'protocol-delivery-recovery',
  group: 'delivery',
  title: 'Outcome Unknown',
  pageType: 'concept',
  owner: 'live-protocol',
  surface: 'package-public',
  implementationStatus: 'current',
  evidence: ['source-verified', 'unit-verified'],
  guaranteeScope: ['single-process'],
  sourceRevision: '2026-08-13',
  sourceFiles: [
    'src/protocol/LiveProtocol.js',
    'src/vnext/delivery/LiveOperationLedger.js',
  ],
  tests: [],
  examples: [],
  configKeys: [],
  environmentVariables: [],
  contentStatus: 'planned',
}
```

Visible ordering must not be encoded into permanent page IDs.

---

# 9. Documentation Runtime Architecture

The documentation implementation must preserve a strict boundary between compact application configuration and large documentation data.

## 9.1 Compact configuration

`config/docs/live.js` should contain only:

- context identity;
- title and branding;
- path matching;
- layout policy;
- compact fallback navigation;
- small feature flags.

It must not embed:

- the complete page catalog;
- search indexes;
- sitemaps;
- coverage ledgers;
- source indexes;
- generated reference manifests;
- every focused sidebar.

## 9.2 Runtime catalog

Keep the full catalog outside compiled Config, for example:

```text
app/Docs/Live/catalog.js
app/Docs/Live/sidebars.js
app/Docs/Live/register.js
resources/docs/live/manifests/*
```

The runtime route registrar may import these structures after application boot without making them part of the recursively compiled configuration snapshot.

## 9.3 Side-effect-free route registration

The route module should export a registrar:

```text
registerLiveOfficialDocumentation(router, options)
```

It must not call the Router facade merely because the module was imported. The application route bootstrap should invoke it after a real router instance exists.

This makes syntax/import validation possible without manufacturing hidden global application state and avoids facade-context failures during installation validation.

## 9.4 SDSPA ownership

The documentation application should use:

```text
RawNode View       complete first render and Markdown/docs compilation
RawNode SDSPA      broad documentation navigation
Live               bounded interactive documentation examples
Reactive           local calculators and high-frequency examples
Live page modules  page-scoped enhancement only
```

Live must not become a second documentation router.

## 9.5 Payload boundaries

An SDSPA page response should carry:

- the current article;
- current page metadata;
- the focused sidebar required for that context;
- breadcrumbs and previous/next records;
- page-scoped module declarations.

It should not carry the complete search index, coverage ledger, or generated manifest. Large projections should be static files or bounded metadata endpoints.

---

# 10. Example and Tutorial Standards

Every runnable example must declare:

```text
Layer
Runtime owner
Profile or environment mode
Required services
Guarantee scope
Topology or process count
Browser requirements
Connection ownership
Cleanup responsibility
Expected result
Failure behavior
Delivery-state implications
Validation evidence
```

Example:

```text
Layer: Protocol and Delivery
Owner: RawNode Live server runtime
Environment: production defaults
Services: WebSocket + Live
Guarantee scope: same-process reconnect
Cleanup: close client and application
Validation: server integration + browser harness
```

Complete examples must live in one canonical source tree and be embedded or linked into focused pages.

---

# 11. Testing and Certification Matrix

## 11.1 Source and package gates

- syntax-check all source and example modules;
- verify current package exports and public subpaths;
- verify provider bindings and application helpers;
- verify command descriptors;
- compare generated reference against current source;
- fail on undocumented public-surface drift.

## 11.2 Server gates

- component lifecycle;
- props resolution and reconciliation;
- explicit actions;
- forms;
- tree identity and disposal;
- signed snapshots;
- operation ledger;
- scheduling and cancellation;
- state-store conflict behavior;
- room authorization;
- protocol negotiation and delivery states.

## 11.3 Browser gates

- boot and cleanup;
- ownership regions;
- graph and patch sequencing;
- input, focus, selection, and scroll preservation;
- morph-runtime present and absent;
- transitions;
- commands;
- batching;
- stream patches;
- optimistic UI;
- offline policies;
- multi-tab claims;
- upload manager endpoint contracts;
- Studio inspectors;
- memory and listener leak checks.

## 11.4 Page and SDSPA gates

- complete direct HTTP response;
- direct deep link;
- refresh;
- SDSPA navigation without full reload;
- back/forward history;
- title and head updates;
- asset and import-map reconciliation;
- page-module mount and unmount;
- Live action after SDSPA navigation;
- graceful non-SDSPA fallback.

## 11.5 Redis and multi-node gates

Separate tests must cover:

- Redis state get/put/CAS/lock;
- Redis loss and recovery;
- Pub/Sub fanout;
- duplicate delivery observation;
- two-process broadcasts;
- rolling restart;
- same-process resume success;
- different-process resume miss and rehydration;
- process-local presence boundaries.

A multi-node page may receive `production-validated` only after the exact scenario has run against multiple processes.

---

# 12. Benchmarking Standards

Benchmarks must report more than operations per second.

Record:

- throughput;
- p50, p95, p99, and maximum latency;
- event-loop delay;
- browser main-thread time;
- patch duration;
- payload bytes;
- allocation and heap growth;
- retained DOM nodes;
- listeners and observers after cleanup;
- scheduler queue depth;
- operation-ledger occupancy;
- state-store latency;
- reconnect and rehydration time;
- Redis and cluster fanout latency.

Benchmark scenarios should include:

```text
small Counter action
form validation failure and success
nested tree update
targeted child patch
large bounded HTML patch
morph runtime present vs fallback
batch of actions
stream patch sequence
offline journal reconciliation
same-process reconnect/resume
Redis state CAS
cross-process broadcast
full-page SDSPA navigation with Live remount
```

Claims must state hardware, Node.js version, browser version, source revision, configuration, concurrency, payload shape, and whether tracing/diagnostics were enabled.

---

# 13. Publication Sequence

## Phase 0 — Source lock and documentation infrastructure

- freeze source revision;
- build public-surface manifest;
- build coverage ledger;
- establish compact Config boundary;
- build side-effect-free route registrar;
- establish page metadata and evidence schema;
- establish direct-render and SDSPA validation.

## Phase 1 — First success and core concepts

- Start Here;
- Counter tutorial;
- core architecture and ownership;
- provider and project setup.

## Phase 2 — Components, props, actions, forms, trees, and views

- component lifecycle;
- typed props;
- explicit actions;
- forms;
- trees;
- RNV and Markdown views.

## Phase 3 — Browser, Reactive, and full-page applications

- Browser Control Plane;
- ownership and patches;
- Reactive integration;
- full-page Live;
- SDSPA.

## Phase 4 — Protocol, state, Redis, and cluster boundaries

- protocol v3;
- eleven delivery states;
- operation ledger;
- scheduler;
- resume and rehydration;
- state stores;
- rooms;
- best-effort cluster fanout;
- roadmap separation.

## Phase 5 — Security, integrations, Studio, and production

- security model;
- framework integrations;
- Studio manual;
- health and diagnostics;
- deployment and incident runbooks.

## Phase 6 — Cookbook, applications, internals, and generated reference

- task-oriented recipes;
- four complete applications;
- internal architecture;
- generated API, configuration, command, event, error, metric, and browser references.

## Phase 7 — Certification

- browser matrix;
- Redis integration;
- multi-process validation;
- soak tests;
- performance reports;
- release gates;
- final source drift check.

---

# 14. Final Acceptance Checklist

## Architecture and ownership

- [ ] Live, Browser Control Plane, View, Reactive, SDSPA, and transport ownership are consistent.
- [ ] No page implies a second socket, router, reactive engine, Markdown parser, or import-map authority.
- [ ] All integration-dependent features identify the missing side of the contract.

## Source correctness

- [ ] Protocol v3 and all eleven delivery states are exact.
- [ ] At-least-once and exactly-once semantics are stated accurately.
- [ ] Same-process resume is not presented as durable or cluster-wide.
- [ ] Redis history and TTL are not claimed unless implemented and tested.
- [ ] Cluster fanout is labeled best-effort.
- [ ] Ordering, fencing, durable cluster status, distributed presence, and cluster-wide resume are roadmap unless implemented later.
- [ ] Room encryption and rate metadata are not presented as self-enforcing.
- [ ] Upload and stream producer requirements are explicit.
- [ ] Conditional morph behavior is documented.
- [ ] Multi-tab coordination is not described as shared-socket multiplexing.
- [ ] Live environment presets are not presented as a nonexistent compatibility-profile API.

## Documentation runtime

- [ ] `config/docs/live.js` remains compact.
- [ ] Large catalog and manifest structures remain outside compiled Config.
- [ ] Route modules do not self-register through a facade at import time.
- [ ] Direct URL, refresh, and SDSPA navigation render equivalent canonical content.
- [ ] Search, sitemap, coverage, and reference projections are bounded and lazily served.

## Learning and content

- [ ] A developer reaches a working Counter immediately.
- [ ] The progressive tutorial remains one continuous application.
- [ ] Every advanced page declares ownership, scope, failure behavior, and evidence.
- [ ] Current, experimental, integration-dependent, compatibility, and roadmap pages are visibly different.
- [ ] Complete examples are centralized.

## Validation

- [ ] Public exports and service bindings match source.
- [ ] Examples pass syntax and import checks.
- [ ] Server tests pass.
- [ ] Browser harnesses pass.
- [ ] SDSPA lifecycle tests pass.
- [ ] Redis tests pass where claimed.
- [ ] Multi-node tests pass where claimed.
- [ ] Cleanup and memory evidence is recorded.
- [ ] Performance claims carry reproducible reports.

## Operations

- [ ] Security checklist is complete.
- [ ] Production configuration reference is exact.
- [ ] Health, metrics, logging, and diagnostics are documented.
- [ ] Graceful shutdown and drain behavior are tested.
- [ ] Redis, transport, resume, cluster, and deployment incident runbooks exist.
- [ ] Rolling-deployment and rollback procedures are validated.

---

# 15. Final Positioning

RawNode Live should be presented exactly as the current implementation supports it:

```text
Simple to begin:
    one component
    one view
    one explicit action

Deep when needed:
    typed props
    signed component snapshots
    nested component trees
    bounded scheduling and operation replay
    ownership-aware browser patches
    local Reactive integration
    full-page SDSPA applications
    Redis-backed state
    best-effort multi-node fanout
    Studio definitions and manifests
    production diagnostics and runbooks
```

The public positioning should be:

> **RawNode Live is a simple-to-start, deeply sophisticated, server-authoritative full-stack application platform.**

The documentation earns that statement by being precise about ownership, exact about delivery semantics, narrow about current distributed guarantees, explicit about integration boundaries, and rigorous about evidence.

