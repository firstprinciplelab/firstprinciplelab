---
title: RawNode Live Official Documentation Master Plan
subtitle: Production and Enterprise Documentation Architecture
version: 2.0.0
status: approved-planning-baseline
product: RawNode Live
source_authority: latest-uploaded-rawnode-source
last_reviewed: 2026-08-11
---

# RawNode Live Official Documentation Master Plan

## Production and Enterprise Documentation Architecture

## Executive Summary

RawNode Live has evolved from a realtime server-component module into a broad, server-authoritative application platform. Its official documentation must now do more than describe individual APIs. It must teach a coherent execution model, provide a progressive learning path, document precise runtime ownership, expose exact reference material, prove claims with source and test evidence, and support enterprise deployment and governance.

This master plan defines the production documentation system for RawNode Live.

The central recommendation is to separate **coverage** from **navigation**:

```text
1. master-plan.md
   Public information architecture, learning progression,
   page taxonomy, governance, and publication roadmap.

2. coverage-matrix.md
   Every capability, API, command, event, error, test,
   integration, benchmark, failure mode, and operational requirement.

3. generated-reference-manifest.json
   Source-derived exports, service bindings, configuration,
   lifecycle hooks, directives, protocol packets, events,
   errors, metrics, browser globals, commands, and type surfaces.
```

The public documentation should remain approachable while the underlying coverage and proof system remains exhaustive.

The complete documentation must tell one continuous story:

> Start with one small server-authoritative component. Progress naturally toward nested signed component trees, validated forms, realtime state, a sophisticated browser control plane, full-page SDSPA applications, Redis-backed persistence, recoverable delivery semantics, multi-node deployment, and deterministic enterprise governance.

---

# 1. Documentation Mission

The RawNode Live documentation must establish RawNode Live as:

- simple to start;
- structured and developer-joyful;
- explicit about server authority;
- exact about browser and transport ownership;
- safe by default;
- honest about delivery guarantees and validation status;
- deeply capable for advanced applications;
- production-operable;
- enterprise-governable;
- source-verifiable;
- zero-dependency and build-free for normal application usage.

The documentation must support both of these experiences:

```text
Beginner experience
    Build and run a Counter quickly.

Enterprise experience
    Design, secure, test, observe, scale, recover,
    and govern a clustered Live application.
```

The first experience must not be buried under internals. The second must not be reduced to marketing language.

---

# 2. Canonical Runtime Ownership

The official documentation must consistently teach one ownership model.

```text
RawNode Live
    authoritative component state
    explicit server actions
    signed snapshots
    component trees
    realtime interaction
    persistence coordination
    rooms, broadcasts, and delivery semantics

RawNode View
    RNV rendering
    Markdown and docs rendering
    layouts and presentation
    import maps
    front matter
    safe HTML
    rendering caches

RawNode Reactive
    local signals
    computed state
    local effects
    client components
    directives
    browser-owned state
    high-frequency local interaction

RawNode SDSPA
    HTTP navigation
    history
    head reconciliation
    asset transactions
    page-module lifecycle
    scroll and focus restoration

RawSocketClient
    physical realtime connection
    acknowledgement correlation
    heartbeats
    reconnect behavior
    browser backpressure
    bounded transport queueing
```

The concise architectural statement is:

> **Live owns truth. Reactive owns immediacy. View owns structure. SDSPA owns navigation. RawSocketClient owns transport.**

This statement should appear near the beginning of the documentation and remain consistent across tutorials, reference pages, architecture pages, and production guidance.

The documentation must never imply that RawNode Live creates:

- a second WebSocket connection;
- a second browser router;
- a second reactive engine;
- a second Markdown parser;
- a second component registry;
- a second import-map authority;
- a second SDSPA page-module lifecycle.

---

# 3. Authoritative Source Policy

The latest uploaded RawNode source is the sole implementation authority for current documentation claims.

The documentation process must inspect and index, where relevant:

```text
RawNode Live server implementation
RawNode Live browser implementation
resources/assets/js/live.js
resources/assets/js/rawnode-live-page.js
resources/assets/js/rawnode-sdspa.js
resources/assets/js/rawnode-reactive.js
resources/assets/js/live/**
RawSocketClient browser graph
LiveServiceProvider
ViewServiceProvider
WebSocketServiceProvider
SDSPA provider and configuration
config/live.js
config/importmap.js
config/sdspa.js
current Live layouts
current routes and full-page integration
current package exports
current commands
current tests
current fixtures
current benchmarks
current type declarations
current compatibility adapters
current examples
Live Studio sources and configuration
```

No page may document a symbol because it “sounds correct” or resembles another framework.

Every documented symbol must be classified as one of:

| Classification | Meaning |
|---|---|
| **Package-public** | Exported through the supported package surface |
| **Framework-bound public service** | Registered through the application container or provider contract |
| **Browser-public** | Exposed through the supported browser runtime or global API |
| **Operational** | CLI, Studio, diagnostics, deployment, health, or governance surface |
| **Compatibility** | Preserved behavior for existing applications, but not necessarily preferred |
| **Internal** | Implementation detail for contributors and architecture readers |
| **Roadmap** | Proposed, incomplete, or not yet safe to present as current API |

The documentation build must prevent internal or roadmap APIs from appearing as stable public contracts.

---

# 4. Documentation Evidence Model

Every important claim should declare its evidence level.

## 4.1 Feature evidence labels

```text
Source-verified
Test-verified
Browser-verified
Deployment-validated
Server-only
Browser integration
Framework integration
Full-page Live
SDSPA integration
Production
Enterprise
External infrastructure required
Manual validation required
Compatibility example
Application extension
```

## 4.2 Completion-state labels

```text
Designed
Implemented
Automated
Executed
Production-proven
```

Example:

```text
Status: Implemented
Evidence: Source-verified, test-verified
Browser matrix: Chromium executed; Safari not executed
Deployment status: Production validation required
```

The documentation must never treat “implemented” as identical to “production-proven.”

---

# 5. Stability Labels

Every canonical page must declare one stability status.

| Status | Meaning |
|---|---|
| **Stable** | Recommended public application contract |
| **Advanced** | Supported public capability requiring deeper knowledge |
| **Compatibility** | Preserved behavior, but not preferred for new applications |
| **Operational** | CLI, Studio, deployment, diagnostics, or governance material |
| **Experimental** | Implemented, but the contract may still evolve |
| **Internal** | Architecture and contributor documentation |
| **Roadmap** | Proposed or incomplete; not usable as a current API |

The status must appear in page metadata and visibly near the page title where appropriate.

---

# 6. Documentation Page Archetypes

One universal page template would create unnecessary repetition. The documentation should use distinct archetypes.

## Concept

Explains the mental model, runtime ownership, boundaries, tradeoffs, and applicability.

## Guide

Teaches one supported capability progressively.

## How-to

Solves one focused task with minimal conceptual overhead.

## Tutorial

Builds an end-to-end application or feature through complete files and commands.

## Reference

Records exact signatures, exports, options, configuration, lifecycle hooks, packets, events, errors, metrics, and return values.

## Operations

Explains deployment, health, diagnostics, scaling, recovery, incident response, security posture, and production validation.

## Contributor / Internals

Explains implementation architecture, extension boundaries, lifecycle ownership, and compatibility constraints.

---

# 7. Required Structure for Tutorials and Recipes

Every substantial tutorial or cookbook recipe should include:

```text
Purpose
Level
Runtime ownership
Prerequisites
Directory structure
Complete files
Commands
Expected result
Execution flow
Failure behavior
Cleanup behavior
Production notes
Verification procedure
Evidence status
```

Reference pages should not duplicate entire projects. They should link to canonical fixtures and examples.

---

# 8. Top-Level Documentation Pillars

```text
RawNode Live
│
├── I. Build Live Applications
│   ├── components
│   ├── state and lifecycle
│   ├── views
│   ├── props
│   ├── actions
│   ├── forms
│   ├── nested trees
│   └── application data
│
├── II. Browser and Page Platform
│   ├── client engine
│   ├── Browser Control Plane
│   ├── DOM ownership and patches
│   ├── Reactive integration
│   ├── full-page Live
│   ├── Markdown-backed Live
│   └── SDSPA
│
├── III. Realtime and Distributed Runtime
│   ├── transport
│   ├── protocol
│   ├── delivery semantics
│   ├── scheduling and idempotency
│   ├── rooms and broadcasts
│   ├── persistence and Redis
│   ├── reconnect and resume
│   ├── offline and multi-tab
│   └── clustering
│
└── IV. Studio, Operations, and Reference
    ├── security
    ├── configuration
    ├── diagnostics and metrics
    ├── Live Studio
    ├── testing and benchmarking
    ├── deployment
    ├── API reference
    └── internals
```

---

# 9. Recommended Documentation Books

The public documentation should contain approximately **140–165 canonical pages**. The exhaustive coverage matrix may contain many more indexed requirements, but the public sidebar should remain navigable.

## Book 1 — Start Here

Goal: get a developer to a working component quickly.

1. RawNode Live Overview
2. The Server-Authoritative Mental Model
3. Runtime Ownership
4. Requirements and Service Providers
5. Installation
6. Publishing Browser Assets
7. Your First Counter
8. Create a Live Route
9. Create an RNV View
10. Run and Verify the Component
11. What Happens When You Click
12. Project Conventions
13. Development Diagnostics
14. Next Steps

The first tutorial should be a working Counter, not API inspection. API inspection belongs in Reference and Internals.

## Book 2 — Components, State, and Lifecycle

1. `LiveComponent`
2. Component Identity and Keys
3. Initial State
4. Public State and Protected State
5. Mounting
6. Hydration
7. Dehydration
8. Rendering
9. `renderInner()`
10. RNV-backed Rendering
11. Lifecycle Overview
12. `propsUpdating()`
13. `propsUpdated()`
14. Action Lifecycle
15. Render Lifecycle
16. Unmounting
17. Cleanup and Disposal
18. Error and Exception Behavior
19. Component Metadata
20. Testing a Component in Isolation

Canonical lifecycle diagram:

```text
construct
    ↓
mount or restore
    ↓
hydrate
    ↓
synchronize allowed state
    ↓
action middleware
    ↓
beforeAction
    ↓
action method
    ↓
afterAction
    ↓
rendering
    ↓
dehydrate
    ↓
response
    ↓
unmount / dispose / destroy
```

The lifecycle reference must distinguish hooks that are actively invoked from hooks that are reserved or incompletely wired.

## Book 3 — Props, Actions, Forms, and Data

1. Explicit Actions
2. Action Definitions
3. Parameter Validation
4. Action Middleware
5. Authorization Boundaries
6. Acknowledgements and Loading
7. Cancellation and Timeouts
8. Browser-to-Server Synchronization
9. Sync Allowlists
10. Model Binding
11. `LiveForm`
12. Form Rules
13. Error Bags
14. Dirty and Touched State
15. Form Submission
16. Validation with RawNode Validator
17. Registration Form Tutorial
18. RawMongo Model Binding
19. Transactions and Failure Recovery
20. Pagination and Bounded Collections
21. Files and Upload Tasks
22. Production Form Security

The registration tutorial should be the flagship forms example because it proves:

```text
data binding
model synchronization
server validation
duplicate checks
password hashing
allowlisted model projection
RawMongo persistence
events
rate limiting
error rendering
success rendering
```

## Book 4 — Component Trees and Composition

1. Nested Components
2. Parent and Child Identity
3. Stable Child Keys
4. Typed Props
5. Defaults and Coercion
6. Prop Validation
7. Sensitive Props
8. Immutable Props
9. Parent-to-Child Updates
10. `propsUpdated()`
11. Child-Local State Preservation
12. Child Actions
13. Parent Rerenders
14. Child Replacement
15. Child Removal
16. Recursive Disposal
17. Repeated Children
18. Tree Reordering
19. Component Communication
20. Events Between Components
21. Slots and Composition Status
22. Tree Diagnostics

The nested child example should become a canonical tutorial demonstrating:

```text
stable identity
local state preservation
parent-driven props
propsUpdated lifecycle
child actions
targeted rerendering
recursive cleanup
```

## Book 5 — Views and Rendering

1. Live Rendering Overview
2. RNV Views
3. `renderInner()` Overrides
4. View Data and State Authority
5. Full-Page Layouts
6. Unified Live View Descriptors
7. Markdown-backed Live Views
8. Docs-oriented Markdown Views
9. Trust Profiles
10. Front Matter Ownership
11. Embedded View Components
12. Embedded Live Components
13. Page Modules
14. Rendering Security
15. View Caches
16. View and Live Error Boundaries
17. Rendering Performance
18. Choosing RNV, Markdown, or Docs Format

This book must repeat one ownership rule:

> RawNode View owns RNV and Markdown compilation. RawNode Live owns interactive component state and rerendering.

## Book 6 — The Browser Control Plane

1. Browser Runtime Overview
2. Boot Sequence
3. Component Discovery
4. Browser Component Identity
5. Directives and Modifiers
6. Loading State
7. Operation Journal
8. Delivery State in the Browser
9. Browser Diagnostics
10. Ownership Regions
11. Live-owned Regions
12. Reactive-owned Regions
13. Client-owned Regions
14. Hybrid Regions
15. Patch Pipeline
16. Keyed DOM Reconciliation
17. Focus Preservation
18. Selection and Dirty-Input Preservation
19. Transitions
20. Safe Browser Commands
21. Request Batching
22. Streaming Collections
23. Optimistic Transactions
24. Offline Coordination
25. Multi-tab Coordination
26. Upload Tasks
27. Browser Memory and Cleanup
28. Extending the Control Plane Safely

Required architecture note:

```text
Browser Control Plane
    owns component behavior and DOM coordination

LiveClientTransport
    adapts Live protocol to RawSocketClient

RawSocketClient
    owns the physical connection
```

## Book 7 — RawNode Reactive Integration

1. Why Live and Reactive Work Together
2. Server State vs Local State
3. Local Signals
4. Derived State
5. Local Effects
6. Reactive-owned Regions
7. Hybrid Components
8. Reactive Stores
9. Browser Cache
10. Optimistic Local Presentation
11. High-frequency Interaction
12. Animation and Dragging
13. Offline Local State
14. Lifecycle and Cleanup
15. Avoiding a Second Router
16. Avoiding a Second Transport
17. Kanban Board Tutorial

Central rule:

```text
Use Live for authority.
Use Reactive for latency-sensitive local behavior.
```

## Book 8 — Full-Page Live and SDSPA

1. Full-Page Live Overview
2. `Router.live()`
3. `LivePageRenderer`
4. Live Page Layouts
5. Live Page Configuration
6. Initial Server Rendering
7. Progressive Enhancement
8. The Live Page Browser Adapter
9. SDSPA Ownership
10. Page Targets and Layout Targets
11. Page Modules
12. Assets and Import Maps
13. Head Reconciliation
14. History
15. Scroll Restoration
16. Focus Restoration
17. Accessibility Announcements
18. Redirects and Errors
19. Build and Import-map Mismatch
20. Live After SDSPA Navigation
21. Direct Deep-link Verification
22. Full-Page Application Tutorial

The documentation must explicitly distinguish:

```text
Live action updates
    component-targeted realtime interaction

SDSPA navigation
    document-level HTTP page transition
```

## Book 9 — Transport, Protocol, and Delivery

1. Protocol Architecture
2. Protocol Negotiation
3. Current Protocol Versions
4. Tuple Compatibility
5. Packet Shapes
6. Hello and Capability Negotiation
7. Live Actions
8. Acknowledgements
9. Delivery States
10. Operation IDs
11. Operation Fingerprints
12. Idempotency
13. The Operation Ledger
14. Per-component Scheduling
15. Deadlines
16. Cancellation
17. Status Reconciliation
18. `outcomeUnknown`
19. Reconnect
20. Resume Tokens
21. Rehydration
22. Protocol Errors
23. Protocol Testing

Every delivery page must distinguish:

```text
not admitted
queued
written
possibly executed
server rejected
acknowledged
outcome unknown
```

A timeout must never be described as proof that the action did not execute.

## Book 10 — State, Rooms, Realtime, and Clustering

1. State Ownership
2. Memory State
3. Redis State
4. Persistence Scope
5. Persistent Fields
6. Room-scoped State
7. Connection-scoped State
8. User-scoped State
9. Tenant-scoped State
10. Rooms
11. Signals
12. Broadcasts
13. Presence
14. Redis Fanout
15. Cluster Architecture
16. Multi-node Component Delivery
17. Ordering and Fencing
18. Durable Transport Status
19. Degraded Redis Behavior
20. Graceful Cluster Shutdown
21. Capacity Planning
22. Multi-node Validation

Each page must state whether its guarantees are:

```text
single process
same-process reconnect
multi-process
multi-node
durable
best-effort
production-validated
```

## Book 11 — Security and Enterprise Integration

1. Security Model
2. Signed Snapshots
3. Component Identity
4. Explicit Action Exposure
5. Sync Allowlists
6. Payload Limits
7. Prototype-pollution Protection
8. Room Validation
9. Sensitive Props
10. Secrets and Key Rotation
11. Auth Integration
12. Access and Policy Integration
13. Session Integration
14. CSRF and HTTP Boundaries
15. Tenant Isolation
16. Rate Limiting
17. Browser Command Security
18. CSP
19. Upload Security
20. Audit Events
21. Security Failure Modes
22. Production Security Checklist

Typed props and browser-visible metadata must never be presented as substitutes for authorization.

## Book 12 — Live Studio and Developer Tooling

1. Live Studio Overview
2. Studio Architecture
3. Definitions
4. Component Definitions
5. Form Definitions
6. Page and Layout Definitions
7. Discovery
8. Validation
9. Linting
10. Analyzers
11. Stories
12. Previews
13. Scenarios
14. Snapshots
15. Manifests
16. Fingerprints
17. Optimization
18. Cluster Diagnostics
19. Delivery Diagnostics
20. Scheduler Diagnostics
21. Resume Diagnostics
22. State Diagnostics
23. Studio Metrics
24. Production Manifest Policy
25. CI Integration

Live Studio should be a dedicated documentation pillar, not scattered across ordinary component pages.

## Book 13 — Production Operations

1. Production Checklist
2. Configuration Profiles
3. Environment Variables
4. Secret Requirements
5. Asset Publication
6. Asset Manifest Verification
7. Health
8. Metrics
9. Logging
10. Tracing
11. Internal Routes
12. Graceful Shutdown
13. Drain and Deployment
14. Redis Failure
15. WebSocket Failure
16. Cluster Failure
17. Incident Diagnosis
18. Performance Budgets
19. Memory Soak
20. Browser Certification
21. Rolling Deployment
22. Rollback

## Book 14 — Tutorials and Cookbook

The tutorial ladder should use evolving applications rather than unrelated snippets.

1. Counter
2. Todo List
3. Contact Form
4. Registration
5. Search
6. Nested Component Dashboard
7. Streamed Activity Feed
8. Realtime Notifications
9. Room-based Chat
10. Hybrid Reactive Kanban
11. Offline-aware Draft Editor
12. Full-page SDSPA Application
13. Multi-tenant Operations Workspace
14. Clustered Realtime Application

## Book 15 — Reference and Internals

Generated or source-indexed reference pages:

```text
Server API
Browser API
Package exports
Service bindings
Application helpers
Component lifecycle
Directives
Modifiers
View descriptors
Typed props
Action definitions
Configuration
Environment variables
Protocol packets
Delivery states
Events
Error codes
Metrics
Health shapes
Console commands
Browser globals
Type declarations
Compatibility surfaces
Deprecations
Internal architecture
Extension contracts
```

---

# 10. Recommended Learning Progression

```text
Understand server authority
        ↓
Build a working Counter
        ↓
Add an RNV view and route
        ↓
Understand state and lifecycle
        ↓
Expose explicit actions
        ↓
Bind browser input safely
        ↓
Build and validate forms
        ↓
Learn typed props
        ↓
Compose nested keyed components
        ↓
Preserve child-local state
        ↓
Add events, rooms, and broadcasting
        ↓
Persist state
        ↓
Understand operation identity and delivery guarantees
        ↓
Understand scheduling, cancellation, and resume
        ↓
Enter the Browser Control Plane
        ↓
Learn DOM ownership and patching
        ↓
Add Reactive local behavior
        ↓
Use batching, streams, optimistic state, offline, tabs, and uploads
        ↓
Build full-page Live applications
        ↓
Add SDSPA navigation correctly
        ↓
Secure with Auth, Access, Session, and tenant policies
        ↓
Operate with Redis and clustering
        ↓
Validate and govern with Live Studio
        ↓
Deploy and certify production systems
        ↓
Study complete reference and internals
```

---

# 11. Audience Tracks

The landing page should offer task-oriented entry points.

```text
Build with RawNode Live
├── Create my first component
├── Build a form
├── Compose nested components
├── Build a realtime feature
├── Build a full-page SDSPA application
├── Add local Reactive behavior
├── Persist and cluster Live state
├── Operate Live in production
├── Use Live Studio
└── Browse the complete reference
```

| Audience | Recommended path |
|---|---|
| **Application Developer** | Start, components, actions, forms, trees, tutorials |
| **Frontend / Hybrid Developer** | Browser Control Plane, Reactive, DOM ownership, SDSPA |
| **Backend Developer** | Runtime, actions, validation, state, RawMongo, events |
| **Platform Operator** | Configuration, Redis, metrics, health, cluster, deployment |
| **Security Engineer** | Snapshots, actions, sync policy, tenancy, CSP, audit |
| **Enterprise Architect** | Delivery semantics, state topology, cluster guarantees |
| **Studio / QA Engineer** | Stories, scenarios, snapshots, manifests, browser matrix |
| **Extension Author** | Registries, adapters, directives, commands, lifecycle |
| **Framework Contributor** | Protocol, scheduler, tree runtime, patch pipeline, internals |

---

# 12. Required Page Metadata

Every canonical page should include structured metadata.

```yaml
---
id: live-components-state
title: Component State
description: Define, mutate, sign, restore, and render Live component state.
book: components
group: state-and-lifecycle
status: stable
audience:
  - application
  - backend
runtime:
  - server
  - browser
since: 5.0
sourceRefs:
  - src/live/src/components/LiveComponent.js
  - src/live/src/server/LiveRuntime.js
testRefs:
  - tests/live-vnext/runtime-v3.test.js
browserValidation: not-required
productionValidation: source-and-test-verified
lastVerified: 2026-08-11
---
```

Additional useful fields:

```text
keywords
aliases
prerequisites
relatedPages
compatibility
deprecatedSince
replacement
externalInfrastructure
productionValidation
exampleRefs
commandRefs
errorRefs
```

One canonical catalogue should power:

```text
routes
sidebar
breadcrumbs
previous/next
search
sitemap
versioning
locale navigation
coverage reports
source-drift reports
```

---

# 13. Page-Writing Standards

## 13.1 Every guide must answer five questions

```text
What problem does this solve?
What owns this behavior?
What is the smallest correct example?
What can fail?
What changes in production?
```

## 13.2 Every integration page needs an ownership box

Example:

> **Runtime ownership**
>
> Live owns the component action and authoritative state.  
> Validator owns schema validation.  
> RawMongo owns persistence.  
> RawSocketClient owns transport.  
> The browser never becomes the source of truth.

## 13.3 Every page needs a failure section

Document relevant cases such as:

- invalid input;
- denied action;
- stale revision;
- disconnected transport;
- acknowledgement timeout;
- `outcomeUnknown`;
- missing service;
- capacity limit;
- rendering failure;
- cleanup behavior.

## 13.4 Advanced features need a “Do not use this when…” section

Examples:

- Do not use server round trips for pointer movement.
- Do not queue irreversible actions offline.
- Do not treat browser props as authorization.
- Do not use Live as a second SDSPA router.
- Do not open a second WebSocket.
- Do not persist secrets in browser-visible state.

## 13.5 Keep complete code centralized

Tutorials may contain complete files. Reference pages should link to canonical fixtures rather than copying full projects repeatedly.

## 13.6 Prefer explicit ownership language

Use:

```text
RawNode Live owns...
RawNode View owns...
RawNode SDSPA owns...
RawNode Reactive owns...
RawSocketClient owns...
```

Avoid vague phrases such as “the framework handles it” when the responsible subsystem matters.

---

# 14. Canonical Example Applications

Instead of dozens of unrelated mini-projects, use four evolving applications.

## Application A — Live Essentials

```text
Counter
Todo List
Contact Form
Registration
Search
```

Proves:

```text
state
views
actions
model binding
forms
validation
errors
loading
RawMongo persistence
```

## Application B — Component Workshop

```text
Parent dashboard
Nested children
Typed props
Lifecycle
Child actions
Streams
Events
State preservation
```

Proves component-tree behavior.

## Application C — Browser Power Lab

```text
Reactive local state
Hybrid ownership
Commands
Transitions
Optimistic updates
Offline queue
Multi-tab coordination
Uploads
Diagnostics
```

Proves the Browser Control Plane.

## Application D — Enterprise Operations Workspace

```text
Auth
Access
Session
Multi-tenancy
RawMongo
Redis state
Rooms
Presence
Broadcasting
Cluster
Metrics
Health
Studio manifest
Graceful shutdown
```

Proves production and enterprise operation.

Every focused page may extract one aspect of these applications, but canonical full files should remain centralized.

---

# 15. Documentation Proof System

A production documentation release should generate a proof manifest.

Example:

```json
{
  "page": "live/actions/explicit-actions",
  "sourceRefs": [
    "src/live/src/actions/ActionDefinition.js",
    "src/live/src/server/LiveRuntime.js"
  ],
  "sourceHashes": {},
  "tests": [
    "tests/live-vnext/runtime-v3.test.js"
  ],
  "examples": [
    "examples/live/explicit-actions"
  ],
  "status": "stable",
  "verifiedAt": "2026-08-11T00:00:00.000Z"
}
```

The documentation build should fail when:

- a cited source path no longer exists;
- a public export disappears;
- an example import no longer resolves;
- a command signature changes;
- a configuration key changes;
- a packet or event reference becomes stale;
- a test fixture fails;
- two pages claim conflicting ownership;
- duplicate page IDs or routes exist;
- a stable page cites an internal-only API;
- a roadmap page is linked as stable reference.

Generated inventories should include:

```text
package exports
Live exports
browser exports
service bindings
application helpers
commands
configuration keys
environment variables
lifecycle hooks
directives and modifiers
protocol packets
protocol events
delivery states
error codes
metrics
health fields
browser globals
type declarations
```

---

# 16. Documentation Repository Structure

Recommended structure:

```text
docs/live/
├── README.md
├── master-plan.md
├── coverage-matrix.md
├── generated-reference-manifest.json
├── catalogue.js
├── metadata.schema.json
├── books/
│   ├── 01-start-here/
│   ├── 02-components-state-lifecycle/
│   ├── 03-props-actions-forms-data/
│   ├── 04-component-trees/
│   ├── 05-views-rendering/
│   ├── 06-browser-control-plane/
│   ├── 07-reactive-integration/
│   ├── 08-full-page-live-sdspa/
│   ├── 09-protocol-delivery/
│   ├── 10-state-rooms-cluster/
│   ├── 11-security-enterprise/
│   ├── 12-live-studio/
│   ├── 13-production-operations/
│   ├── 14-tutorials-cookbook/
│   └── 15-reference-internals/
├── applications/
│   ├── live-essentials/
│   ├── component-workshop/
│   ├── browser-power-lab/
│   └── enterprise-operations-workspace/
├── generated/
│   ├── api/
│   ├── commands/
│   ├── config/
│   ├── errors/
│   ├── events/
│   ├── metrics/
│   └── protocol/
├── tests/
│   ├── docs-links.test.js
│   ├── docs-code.test.js
│   ├── docs-source-refs.test.js
│   ├── docs-ownership.test.js
│   ├── docs-example-imports.test.js
│   └── docs-catalogue.test.js
└── tools/
    ├── build-reference.mjs
    ├── build-coverage.mjs
    ├── verify-source-refs.mjs
    ├── verify-code-blocks.mjs
    ├── verify-links.mjs
    ├── verify-ownership.mjs
    └── verify-release.mjs
```

---

# 17. Publication Phases

## Phase 0 — Source Lock and Documentation Infrastructure

Deliver:

```text
canonical source map
public API classification
coverage matrix
documentation catalogue
page metadata schema
source-hash manifest
example test runner
link validator
code-block validator
ownership validator
```

Exit criteria:

- public and internal surfaces are classified;
- page metadata schema is stable;
- generated inventories can be reproduced;
- documentation drift can fail CI.

## Phase 1 — First Success and Component Fundamentals

Publish:

```text
Overview
Quick Start
Counter
Installation
Routes
Views
State
Lifecycle
Actions
Loading
Errors
Testing
```

Release gate:

> A new developer can create and run a Counter without undocumented steps.

## Phase 2 — Forms, Props, and Component Trees

Publish:

```text
binding
forms
validation
registration
typed props
nested components
keys
propsUpdated
child state
tree disposal
```

Release gate:

> The Workshop and registration applications pass server and browser tests.

## Phase 3 — Browser and Page Platform

Publish:

```text
Browser Control Plane
ownership
patching
Reactive integration
full-page Live
Markdown
SDSPA
page modules
history
focus
accessibility
```

Release gate:

> Direct load and repeated SDSPA navigation work without duplicate mounts, duplicate sockets, stale listeners, or manual refresh.

## Phase 4 — Realtime and Distributed Runtime

Publish:

```text
protocol
delivery states
operation ledger
scheduler
cancellation
resume
state stores
rooms
broadcasts
Redis
cluster
```

Release gate:

> Delivery guarantees and deployment boundaries are tested and described honestly.

## Phase 5 — Security and Production Operations

Publish:

```text
Auth
Access
Session
tenancy
security model
metrics
health
deployment
capacity
incident response
graceful shutdown
```

Release gate:

> Production checklist, failure drills, rollback, and key rotation are documented.

## Phase 6 — Live Studio, Tutorials, and Generated Reference

Publish:

```text
Studio
stories
previews
scenarios
snapshots
manifests
diagnostics
tutorial applications
API reference
error matrix
event matrix
command reference
internals
```

Release gate:

> All stable public contracts are indexed from source and linked to tests.

## Phase 7 — Certification

Execute:

```text
Chromium
Firefox
Safari
mobile Chrome
mobile Safari
keyboard
screen reader
reduced motion
high contrast
offline and reconnect
multi-tab
memory soak
Redis failure
multi-process
multi-node
rolling deployment
```

Only after this phase should the strongest production-certification badges appear.

---

# 18. Browser Validation Matrix

The official documentation must record actual execution status for:

```text
Direct full-page load
First interaction after load
Repeated Live actions
Repeated SDSPA navigation
Back and forward history
Hash navigation
Focus restoration
Text selection preservation
Dirty input preservation
IME composition
Nested component rerendering
Reactive-owned region preservation
Client-owned region preservation
Page-module mount and unmount counts
Live root discovery after navigation
Connection count stability
Reconnect and resume
Offline-safe actions
Multi-tab leadership
Listener and timer cleanup
Memory retention
Reduced motion
Keyboard-only use
Screen-reader announcements
```

A browser matrix page should distinguish:

```text
not required
source verified
harness automated
executed
passed
failed
manual validation required
```

---

# 19. Testing Strategy

The documentation itself must be testable.

## 19.1 Documentation tests

- source reference validation;
- code-block syntax validation;
- example import validation;
- route and link validation;
- duplicate ID detection;
- metadata schema validation;
- ownership consistency validation;
- status-label validation;
- generated-reference drift detection;
- stale configuration detection;
- stale command signature detection.

## 19.2 Example tests

Every major example should include relevant coverage for:

- initial render;
- admitted action;
- denied action;
- validation failure;
- loading-state cleanup;
- stale revision;
- timeout classification;
- reconnect behavior;
- disposal;
- persistence;
- browser interaction where applicable.

## 19.3 Production conformance tests

Enterprise sections should include:

- Redis unavailable;
- cluster node failure;
- graceful drain;
- key rotation;
- stale snapshot rejection;
- duplicate operation replay;
- room authorization failure;
- capacity overflow;
- browser reconnect storms;
- memory soak;
- multi-tab failover.

---

# 20. Benchmarking Standards

Benchmark pages must state exactly what was measured.

Required dimensions where meaningful:

```text
p50
p95
p99
throughput
event-loop delay
allocation or retained memory
payload size
cache hit rate
queue depth
patch duration
render duration
operation admission rate
scheduler concurrency
reconnect recovery time
```

Every benchmark must declare whether it includes:

```text
native browser
network
TLS
Redis
MongoDB
multi-process
multi-node
competitors
fake infrastructure
synthetic DOM
```

RawNode-only microbenchmarks must not be presented as complete production-capacity or cross-framework results.

---

# 21. Security Documentation Requirements

Every security-sensitive feature must document:

- trust boundary;
- server authority;
- accepted browser input;
- rejected browser input;
- payload and nesting limits;
- identity scope;
- tenant scope;
- signature or integrity protection;
- replay behavior;
- failure behavior;
- logging and redaction;
- production configuration;
- test evidence.

The security book must include explicit warnings against:

```text
client-minted component identity
browser-supplied authorization state
unbounded synchronized state
arbitrary browser JavaScript commands
unsafe offline replay
secret-bearing public props
cross-tenant status lookup
unvalidated room names
unrestricted upload destinations
```

---

# 22. Production Operations Requirements

The operations manual must include:

```text
required secrets
key separation and rotation
asset publication
manifest integrity
health checks
readiness checks
metrics
logging
redaction
tracing
capacity limits
connection limits
shutdown sequence
drain sequence
Redis failure behavior
cluster failure behavior
browser reconnect behavior
rollback procedure
incident runbooks
```

Every operational guarantee must identify the owning subsystem.

---

# 23. Documentation Release Gates

A documentation version is publishable only when:

1. Every page has a unique ID and route.
2. Every stable claim has a current source reference.
3. Every public import is proven by package exports.
4. Every command signature comes from the current command registry.
5. Every configuration key comes from current configuration sources.
6. Every directive and modifier is source-verified.
7. Every important example has an automated test.
8. Browser examples declare actual browser-validation status.
9. No page claims a second socket, router, renderer, or reactive engine.
10. Direct full-page rendering works before Live connects.
11. SDSPA navigation does not require a manual refresh.
12. Live components mount once after navigation.
13. Page modules mount and unmount exactly once.
14. Focused input, selection, and dirty values are tested.
15. Security failures are documented.
16. Production failure behavior is documented.
17. Memory and cleanup behavior are documented.
18. Compatibility behavior is visibly labeled.
19. Roadmap APIs are never presented as current APIs.
20. The complete reference is regenerated from the same source revision.
21. Ownership statements are consistent across all books.
22. Every production badge is backed by executed evidence.
23. All examples resolve through current package aliases and import maps.
24. All generated pages are reproducible.
25. The full documentation verification command passes in CI.

---

# 24. Final Acceptance Checklist

## Architecture and ownership

- [ ] Canonical server runtime identified.
- [ ] Canonical browser runtime identified.
- [ ] Canonical transport owner identified.
- [ ] Canonical View owner identified.
- [ ] Canonical SDSPA owner identified.
- [ ] Canonical Reactive owner identified.
- [ ] No duplicate-runtime claim exists.

## Learning path

- [ ] Counter is the first public tutorial.
- [ ] First success requires no undocumented step.
- [ ] Lifecycle follows state and rendering.
- [ ] Forms follow basic actions and binding.
- [ ] Nested components follow typed props.
- [ ] Browser Control Plane follows server fundamentals.
- [ ] Distributed operation follows protocol fundamentals.

## Source integrity

- [ ] Stable pages cite current source paths.
- [ ] Source hashes are captured.
- [ ] Package exports are generated.
- [ ] Service bindings are generated.
- [ ] Browser globals are generated.
- [ ] Configuration keys are generated.
- [ ] Commands are generated.
- [ ] Errors and events are generated.
- [ ] Protocol packets are generated.

## Examples

- [ ] Live Essentials is complete.
- [ ] Component Workshop is complete.
- [ ] Browser Power Lab is complete.
- [ ] Enterprise Operations Workspace is complete.
- [ ] Complete files are centralized.
- [ ] Focused pages link to canonical fixtures.

## Testing

- [ ] Documentation links pass.
- [ ] Code blocks pass syntax checks.
- [ ] Example imports resolve.
- [ ] Example tests pass.
- [ ] Browser harnesses pass where required.
- [ ] Memory and cleanup checks are recorded.
- [ ] Cluster and Redis failure tests are recorded.

## Production

- [ ] Security checklist is complete.
- [ ] Deployment guide is complete.
- [ ] Rollback guide is complete.
- [ ] Incident runbooks are complete.
- [ ] Browser matrix is explicit.
- [ ] Production badges match executed evidence.

---

# 25. Final Positioning

The official documentation should present RawNode Live as it truly operates:

```text
Start with:

class Counter extends LiveComponent {
  async mount() {
    await super.mount({ count: 0 });
  }

  increment() {
    this.state.count++;
  }
}

Progress toward:

signed nested component trees
typed props
validated forms
ownership-aware browser patches
optimistic and offline coordination
multi-tab operation
full-page SDSPA navigation
Redis-backed state
multi-node broadcasting
production manifests
Live Studio governance
```

The public message should be:

> **RawNode Live is a simple-to-start, deeply sophisticated, server-authoritative full-stack application platform.**

The documentation must earn that statement through clarity, source verification, progressive examples, honest evidence labels, complete failure guidance, and production-grade operational material.

---

# 26. Recommended Deliverables

The documentation program should ultimately ship:

```text
RawNode Live Official Handbook
RawNode Live Tutorials
RawNode Live Cookbook
RawNode Live Browser Platform Guide
RawNode Live Protocol and Delivery Guide
RawNode Live Security Guide
RawNode Live Production Operations Manual
RawNode Live Studio Manual
RawNode Live API Reference
RawNode Live Error and Event Reference
RawNode Live Configuration Reference
RawNode Live Browser Certification Report
RawNode Live Performance and Capacity Report
RawNode Live Coverage Matrix
RawNode Live Generated Reference Manifest
```

Together, these artifacts form the definitive production and enterprise documentation system for RawNode Live.
