Absolutely. RawNode Live should be documented as a **server-authoritative realtime application platform**, not merely as “components over WebSockets.”

The current implementation already supports a much broader model: typed props, signed snapshots, explicit actions, nested component trees, forms, pages/layouts, Markdown-backed views, persistent and clustered state, operation-ledger delivery semantics, keyed scheduling, resumability, batching, and a substantial browser control plane. Studio formally recognizes component types including `component`, `form`, `page`, `layout`, `nested`, `stream`, `upload`, `collaboration`, `wizard`, and `compound`; it also distinguishes server/hybrid ownership and ephemeral/session/persistent/clustered state. 

So I would write **RawNode Live in approximately this progression:**

```text
RawNode Live
│
├── START HERE
│
│   01. Introduction
│   02. What RawNode Live Is
│   03. Why RawNode Live Exists
│   04. Server-Authoritative Interfaces
│   05. The RawNode Live Mental Model
│   06. Live's Place in RawNode
│   07. Live vs Reactive
│   08. Live vs SDSPA
│   09. Live vs WebSocket
│   10. Server State vs Browser State
│
├── GETTING STARTED
│
│   11. Your First Live Component
│   12. Creating a Counter
│   13. The Component Class
│   14. The Component View
│   15. Rendering a Live Component
│   16. Calling Your First Action
│   17. Updating the DOM
│   18. Understanding the Request/Response Cycle
│
├── COMPONENT FUNDAMENTALS
│
│   19. LiveComponent
│   20. Component Names
│   21. Component Keys
│   22. Component Registration
│   23. Automatic Component Discovery
│   24. Component Aliases
│   25. Component Identity
│   26. Client Component IDs
│   27. Component State
│   28. Component Context
│   29. Rendering Components Programmatically
│
├── COMPONENT LIFECYCLE
│
│   30. The Live Component Lifecycle
│   31. mount()
│   32. hydrate()
│   33. hydrated()
│   34. propsUpdating()
│   35. propsUpdated()
│   36. beforeAction()
│   37. afterAction()
│   38. beforeRender()
│   39. rendering()
│   40. rendered()
│   41. exception()
│   42. dehydrate()
│   43. dehydrateHook()
│   44. unmount()
│   45. destroy()
│   46. dispose()
│   47. Component-Owned Cleanup
│
├── STATE
│
│   48. Component State
│   49. Initial State
│   50. Updating State
│   51. State Serialization
│   52. State Revisions
│   53. Server Authority
│   54. Hybrid State Ownership
│   55. Ephemeral State
│   56. Session State
│   57. Persistent State
│   58. Clustered State
│
├── PROPS
│
│   59. Live Props
│   60. Declaring Props
│   61. Typed Props
│   62. Default Values
│   63. Required Props
│   64. Nullable Props
│   65. Prop Coercion
│   66. Unknown Prop Policies
│   67. Prop Validation
│   68. Prop Size Limits
│   69. Sensitive Props
│   70. Props and Nested Components
│   71. Props Lifecycle
│
├── LIVE VIEWS
│
│   72. Rendering Live Views
│   73. Live + RawNode View
│   74. Component View Conventions
│   75. RNV-Backed Live Views
│   76. Passing State to Views
│   77. View Variables
│   78. Variable Contracts
│   79. Sensitive View Variables
│   80. View Trust
│   81. Live View Registry
│
├── MARKDOWN LIVE VIEWS
│
│   82. Markdown-Backed Live Views
│   83. Why Markdown + Live?
│   84. Markdown Front Matter
│   85. Live Components Inside Markdown
│   86. Allowed Markdown Live Components
│   87. Stable Keys in Markdown
│   88. Markdown Component Limits
│   89. Markdown Security
│   90. Interactive Documentation with Live
│
├── ACTIONS
│
│   91. Live Actions
│   92. Explicit Actions
│   93. Declaring Actions
│   94. action()
│   95. Action Parameters
│   96. Action Return Values
│   97. Action Validation
│   98. Action Middleware
│   99. Action Timeouts
│   100. Action Metadata
│   101. Idempotent Actions
│   102. Concurrency Keys
│   103. Calling Actions Programmatically
│
├── BROWSER ACTION DIRECTIVES
│
│   104. rn:click
│   105. rn-click Compatibility Syntax
│   106. Action Parameters in Markup
│   107. .prevent
│   108. .stop
│   109. .self
│   110. .once
│   111. .debounce
│   112. .throttle
│   113. Double-Click Protection
│   114. raw-ignore
│
├── MODEL BINDING
│
│   115. rn:model
│   116. Immediate Binding
│   117. Lazy Binding
│   118. Deferred Binding
│   119. Text Inputs
│   120. Checkboxes
│   121. Radio Inputs
│   122. Selects
│   123. Multiple Selects
│   124. Nested State Paths
│   125. Sync Allow Lists
│   126. Sync Deny Lists
│   127. Safe State Mutation
│
├── FORMS
│
│   128. LiveForm
│   129. form()
│   130. Your First Live Form
│   131. rn:submit
│   132. Form State
│   133. Form Validation
│   134. Validation Rules
│   135. Validation Messages
│   136. Field Errors
│   137. Clearing Errors
│   138. Server-Side Submission
│   139. Loading States
│   140. Preventing Duplicate Submission
│   141. Form Reset
│   142. Multi-Step Forms
│
├── WIZARDS
│
│   143. Live Wizards
│   144. Wizard State
│   145. Step Navigation
│   146. Step Validation
│   147. Preserving Wizard State
│   148. Completing a Wizard
│
├── LOADING & INTERACTION STATES
│
│   149. Live Loading States
│   150. rn:loading
│   151. Loading Classes
│   152. Loading Attributes
│   153. Automatically Disabled Controls
│   154. Concurrent Loading Ownership
│   155. Accessibility During Actions
│
├── POLLING & VISIBILITY
│
│   156. Polling
│   157. rn:poll
│   158. Poll Intervals
│   159. Pausing When Hidden
│   160. Visibility Actions
│   161. rn:visible
│   162. rn:intersect
│   163. Repeating Intersections
│
├── NESTED COMPONENTS
│
│   164. Nested Live Components
│   165. child()
│   166. Parent → Child Props
│   167. Child → Parent Communication
│   168. Stable Child Keys
│   169. Child Identity
│   170. Nested State Ownership
│   171. Nested Action Routing
│   172. Nested Snapshot Security
│   173. Nested Cleanup
│
├── COMPONENT TREES
│
│   174. The Live Component Tree
│   175. LiveComponentTreeRegistry
│   176. LiveTreeRenderSession
│   177. Tree Node Identity
│   178. Tree Node Status
│   179. Tree Depth
│   180. Child Limits
│   181. Signed Descendant Snapshots
│   182. Browser Tree Reconstruction
│   183. Tree Reconciliation
│   184. Tree Diagnostics
│
├── LISTENERS & EVENTS
│
│   185. Component Listeners
│   186. static listeners
│   187. Server Events
│   188. Browser Events
│   189. dispatchBrowserEvent()
│   190. emit()
│   191. Listener Indexing
│   192. Wildcard Listeners
│   193. Cross-Component Communication
│
├── ROOMS
│
│   194. Live Rooms
│   195. Joining Rooms
│   196. Leaving Rooms
│   197. Room Policies
│   198. Public Rooms
│   199. Tenant Rooms
│   200. Private User Rooms
│   201. Room Membership
│   202. Room Naming
│   203. Room Authorization
│
├── REALTIME
│
│   204. Broadcasting
│   205. signal()
│   206. Component Broadcasts
│   207. Room-Scoped Broadcasts
│   208. Broadcast Fields
│   209. Live Updates
│   210. Typing Indicators
│   211. Presence
│   212. Notifications
│   213. Realtime Component Synchronization
│
├── PERSISTENCE
│
│   214. Persistent Live State
│   215. shouldPersist
│   216. Persistence Scopes
│   217. Persistence Keys
│   218. Persisted Fields
│   219. Global Persistence
│   220. Session Persistence
│   221. User Persistence
│   222. Room Persistence
│   223. Tenant Persistence
│   224. Persistence Locking
│   225. State History
│
├── STATE STORES
│
│   226. LiveStateStore
│   227. Memory State
│   228. Redis State
│   229. Choosing a State Driver
│   230. Distributed State
│   231. State Expiration
│   232. State Diagnostics
│
├── TRANSPORT & PROTOCOL
│
│   233. The Live Protocol
│   234. Protocol Version 3
│   235. Protocol Negotiation
│   236. Supported Protocol Versions
│   237. Tuple Compatibility
│   238. LiveConnection
│   239. LiveProtocolRouter
│   240. WebSocket Transport
│   241. TCP Transport
│   242. Transport Independence
│   243. Capability Negotiation
│
├── CONNECTION LIFECYCLE
│
│   244. Connecting
│   245. Authentication
│   246. Heartbeats
│   247. Disconnection
│   248. Automatic Reconnection
│   249. Rejoining Rooms
│   250. Connection State
│   251. Backpressure
│   252. Offline Transport Queues
│
├── DELIVERY SEMANTICS
│
│   253. Live Operation Delivery
│   254. Why Delivery State Matters
│   255. Operation IDs
│   256. Request IDs
│   257. Sequence Numbers
│   258. Not Admitted
│   259. Queued
│   260. Sent
│   261. Written
│   262. Acknowledged
│   263. Completed
│   264. Rejected
│   265. Outcome Unknown
│   266. Action Status
│   267. Status-Before-Retry
│
├── OPERATION LEDGER
│
│   268. LiveOperationLedger
│   269. Recording Operations
│   270. Canonical Results
│   271. Duplicate Operations
│   272. Idempotency
│   273. Result Size Limits
│   274. Ledger Expiration
│   275. Delivery Diagnostics
│
├── ACTION SCHEDULING
│
│   276. LiveActionScheduler
│   277. Why Actions Are Scheduled
│   278. Per-Component Ordering
│   279. Concurrency Keys
│   280. Maximum Concurrency
│   281. Queue Limits
│   282. Per-Key Queue Limits
│   283. Scheduler Timeouts
│   284. Cancellation
│   285. Scheduler Diagnostics
│
├── BATCHING
│
│   286. Live Action Batching
│   287. Batch Size Limits
│   288. Batch Byte Limits
│   289. Batch Concurrency
│   290. Ordered vs Independent Actions
│   291. Browser Request Bundling
│
├── RESUMABILITY
│
│   292. Live Resume
│   293. Resume Tokens
│   294. Resume Registry
│   295. Reconnecting After Interruption
│   296. Reconciling Pending Operations
│   297. Replaying Results
│   298. Rehydration Required
│   299. Resume Security
│   300. Resume Diagnostics
│
├── BROWSER RUNTIME
│
│   301. RawNode Live in the Browser
│   302. The Live Engine
│   303. The Browser Control Plane
│   304. Who Owns the Physical Socket?
│   305. Engine vs Browser Control Plane
│   306. Browser Lifecycle Bus
│   307. Browser Capabilities
│   308. Component Scopes
│   309. Browser Diagnostics
│
├── DOM OWNERSHIP
│
│   310. DOM Ownership
│   311. LiveOwnershipRegistry
│   312. Server-Owned State
│   313. Hybrid Ownership
│   314. Ownership Boundaries
│   315. Preventing Dual Authority
│   316. Live + Reactive Ownership
│   317. Live + SDSPA Ownership
│
├── PATCHING & RECONCILIATION
│
│   318. Server-Driven DOM Patches
│   319. LivePatchPipeline
│   320. LiveMorphAdapter
│   321. Keyed Reconciliation
│   322. Preserving Focus
│   323. Preserving Input Selection
│   324. Preserving Scroll
│   325. Ignored DOM
│   326. Before-Update Events
│   327. After-Update Events
│
├── DOM STATE
│
│   328. LiveDomState
│   329. Form Control Preservation
│   330. Focus Preservation
│   331. Scroll Preservation
│   332. Reconciliation State
│
├── TRANSITIONS
│
│   333. Live Transitions
│   334. LiveTransitionCoordinator
│   335. Enter Transitions
│   336. Leave Transitions
│   337. Transition Timeouts
│   338. Transitions During Server Patches
│
├── LOCAL REACTIVITY
│
│   339. Live + RawNode Reactive
│   340. LiveReactiveAdapter
│   341. Local Component State
│   342. localState()
│   343. setLocalState()
│   344. Server State vs Local State
│   345. Hybrid Components
│   346. Client Companions
│
├── BROWSER COMMANDS
│
│   347. Live Browser Commands
│   348. LiveCommandRegistry
│   349. LiveCommandExecutor
│   350. Built-In Commands
│   351. Custom Commands
│   352. Command Payload Limits
│   353. Command Timeouts
│   354. Command Batches
│
├── STREAMING
│
│   355. Live Streams
│   356. LiveStreamController
│   357. Streaming Lists
│   358. Incremental Patches
│   359. Stream Operation Limits
│   360. Stream HTML Limits
│   361. Cancelling Streams
│
├── OPTIMISTIC UI
│
│   362. Optimistic Live Updates
│   363. LiveOptimisticManager
│   364. Pending
│   365. Acknowledged
│   366. Committed
│   367. Rolled Back
│   368. Conflicted
│   369. Outcome Unknown
│   370. Rollback Functions
│   371. Reconciliation Functions
│
├── OFFLINE
│
│   372. Offline Live Applications
│   373. LiveOfflineCoordinator
│   374. Offline Policies
│   375. Safe Offline Actions
│   376. Offline Operation Storage
│   377. Offline Queue Limits
│   378. Offline TTL
│   379. Reconnection Recovery
│   380. Outcome-Unknown Safety
│
├── MULTI-TAB
│
│   381. Live Across Browser Tabs
│   382. LiveTabCoordinator
│   383. BroadcastChannel
│   384. Storage Fallback
│   385. Tab Heartbeats
│   386. Leader Election
│   387. Operation Claims
│   388. Claim Expiration
│   389. Avoiding Duplicate Work
│
├── UPLOADS
│
│   390. Live Uploads
│   391. LiveUploadManager
│   392. Upload Negotiation
│   393. File Limits
│   394. Chunked Uploads
│   395. Upload Progress
│   396. Finalizing Uploads
│   397. Cancelling Uploads
│   398. Upload Timeouts
│   399. Upload Security
│
├── LIVE PAGES
│
│   400. Full-Page Live Applications
│   401. LivePageRenderer
│   402. Live Page Layouts
│   403. Live SPA Layouts
│   404. Page Configuration
│   405. Page Assets
│   406. rawnode-live-page.js
│   407. Page Modules
│   408. Page Module mount()
│   409. Page Module update()
│   410. Page Module unmount()
│
├── LIVE NAVIGATION
│
│   411. Live Navigation
│   412. Server-Side navigate()
│   413. DOM Replacement
│   414. Layout Replacement
│   415. Extra Regions
│   416. Dynamic Head Updates
│   417. Asset Loading
│   418. URL Replacement
│   419. Redirects
│   420. Hard-Navigation Fallback
│
├── LIVE + SDSPA
│
│   421. Combining Live and SDSPA
│   422. Navigation Authority
│   423. What SDSPA Owns
│   424. What Live Owns
│   425. Activating Live After Navigation
│   426. Re-Scanning Live Components
│   427. Live Page Modules Under SDSPA
│   428. Avoiding Competing SPA Routers
│   429. Layout and Asset Coordination
│
├── LIVE + VIEW
│
│   430. Live + RawNode View
│   431. RNV Rendering
│   432. Markdown Rendering
│   433. View Variables
│   434. Layouts
│   435. Components
│   436. View Trust and Security
│
├── LIVE + REACTIVE
│
│   437. Live + RawNode Reactive
│   438. Shared Browser Runtime
│   439. Local-First Interaction
│   440. Server-Authoritative Interaction
│   441. Client Companions
│   442. Sharing the Realtime Transport
│   443. Preventing Competing Connections
│
├── APPLICATION DEFINITIONS
│
│   444. Live Applications
│   445. LiveApplicationDefinition
│   446. Base Paths
│   447. Application Layouts
│   448. Application Pages
│   449. Application Components
│   450. Application Presets
│   451. Application State
│   452. Application Security
│
├── COMPONENT TYPES
│
│   453. Component Definitions
│   454. Standard Components
│   455. Forms
│   456. Pages
│   457. Layouts
│   458. Nested Components
│   459. Streams
│   460. Upload Components
│   461. Collaboration Components
│   462. Wizards
│   463. Compound Components
│
├── SECURITY
│
│   464. RawNode Live Security Model
│   465. Signed Snapshots
│   466. Snapshot Verification
│   467. Legacy Checksums
│   468. Key Rings
│   469. Secret Rotation
│   470. Explicit Action Enforcement
│   471. Component Instance Binding
│   472. Identity Scope
│   473. Revision Validation
│   474. Prototype Pollution Protection
│   475. Safe Sync Paths
│   476. Room Authorization
│   477. Payload Limits
│   478. Browser Credential Handling
│   479. Production Error Redaction
│
├── CLUSTERING
│
│   480. Running Live Across Multiple Nodes
│   481. LiveCluster
│   482. Redis Cluster Bridge
│   483. Cross-Node Broadcasts
│   484. Clustered State
│   485. Distributed Rooms
│   486. Duplicate Message Protection
│   487. Cluster Diagnostics
│
├── SERVICE PROVIDER & FRAMEWORK LIFECYCLE
│
│   488. LiveServiceProvider
│   489. Service Bindings
│   490. Component Auto-Registration
│   491. View Helper Registration
│   492. Internal Route Registration
│   493. Passive Protocol Binding
│   494. Transport Handoff
│   495. Background Ownership
│   496. Cluster Startup
│   497. Graceful Teardown
│
├── OBSERVABILITY
│
│   498. Live Metrics
│   499. Runtime Health
│   500. Protocol Manifest
│   501. Connection Metrics
│   502. Action Metrics
│   503. Rendering Metrics
│   504. Queue Metrics
│   505. Scheduler Metrics
│   506. Browser Diagnostics
│   507. Prometheus Output
│
├── LIVE STUDIO
│
│   508. Introduction to Live Studio
│   509. Why Live Studio Exists
│   510. Live Definitions
│   511. Definition Discovery
│   512. Live Definition Registry
│   513. Component Definitions
│   514. Form Definitions
│   515. Page Definitions
│   516. Layout Definitions
│   517. Application Definitions
│   518. Variable Contracts
│
├── STUDIO ANALYSIS
│
│   519. Action Analysis
│   520. Props Analysis
│   521. Tree Analysis
│   522. Ownership Analysis
│   523. Dependency Graph
│   524. View Analysis
│   525. Security Analysis
│   526. Room Analysis
│   527. Persistence Analysis
│   528. Production Validation
│
├── STORIES & PREVIEWS
│
│   529. Live Stories
│   530. LiveStoryDefinition
│   531. Story Props
│   532. Story State
│   533. Story Context
│   534. Story Steps
│   535. Expected Results
│   536. Finite Live Previews
│   537. Listener-Free Preview Rendering
│
├── SCENARIOS & SNAPSHOTS
│
│   538. Live Scenarios
│   539. Scenario Runner
│   540. Deterministic Actions
│   541. Live Snapshots
│   542. Snapshot Comparison
│   543. Updating Snapshots
│   544. Regression Testing
│
├── STUDIO MANIFESTS
│
│   545. Live Production Manifests
│   546. Manifest Compilation
│   547. Build IDs
│   548. Component Fingerprints
│   549. Manifest Verification
│   550. Manifest Drift
│   551. Manifest Diffing
│   552. Production Manifest Requirements
│
├── CLI — GENERATION
│
│   553. Live CLI Overview
│   554. make:live
│   555. Generating Components
│   556. Generating Forms
│   557. Generating Pages
│   558. Generating Layouts
│   559. Generating Nested Components
│   560. Generating Streams
│   561. Generating Upload Components
│   562. Generating Collaboration Components
│   563. Generating Wizards
│   564. Generating Compound Components
│   565. Generating Markdown Components
│   566. Generating Stories
│
├── CLI — INSPECTION
│
│   567. live:list
│   568. live:show
│   569. live:actions
│   570. live:props
│   571. live:listeners
│   572. live:forms
│   573. live:pages
│   574. live:views
│   575. live:tree
│   576. live:tree:validate
│   577. live:variables
│   578. live:validate
│   579. live:lint
│
├── CLI — TESTING
│
│   580. live:stories
│   581. live:story:show
│   582. live:preview
│   583. live:scenario
│   584. live:snapshots
│
├── CLI — MANIFESTS
│
│   585. live:manifest:build
│   586. live:manifest:verify
│   587. live:manifest:diff
│   588. live:manifest:fingerprint
│   589. live:optimize
│
├── CLI — DIAGNOSTICS
│
│   590. live:doctor
│   591. live:health
│   592. live:metrics
│   593. live:rooms
│   594. live:state
│   595. live:studio:doctor
│   596. live:studio:health
│   597. live:studio:metrics
│   598. live:cluster:doctor
│   599. live:delivery:doctor
│   600. live:scheduler:doctor
│   601. live:resume:doctor
│   602. live:state:doctor
│   603. live:pages:doctor
│
├── ASSETS & INSTALLATION
│
│   604. Live Browser Assets
│   605. Publishing Live Assets
│   606. Asset Manifests
│   607. Live Page Installation
│   608. Live Page Styles
│   609. Import Maps
│
├── PRODUCTION
│
│   610. Production Configuration
│   611. Production Secrets
│   612. Key Rotation
│   613. Strict Actions
│   614. Strict Props
│   615. Strict Tree Keys
│   616. Default-Deny Rooms
│   617. Redis State
│   618. Clustered Deployment
│   619. Manifest Verification
│   620. Backpressure Limits
│   621. Scheduler Limits
│   622. Graceful Shutdown
│
├── PERFORMANCE
│
│   623. RawNode Live Performance Model
│   624. Server Rendering Costs
│   625. Component Patch Size
│   626. Keyed DOM Reconciliation
│   627. Listener Indexing
│   628. Action Batching
│   629. Scheduler Concurrency
│   630. State Store Latency
│   631. Broadcast Fan-Out
│   632. Browser Mutation Costs
│   633. Measuring Live Performance
│
├── TESTING
│
│   634. Testing Live Components
│   635. Testing Actions
│   636. Testing Props
│   637. Testing Forms
│   638. Testing Nested Trees
│   639. Testing Rooms
│   640. Testing Delivery Semantics
│   641. Testing Reconnection
│   642. Testing Offline Behavior
│   643. Testing Browser Patches
│   644. Testing Production Manifests
│
├── TROUBLESHOOTING
│
│   645. Component Does Not Render
│   646. Action Does Not Fire
│   647. Form Submits Twice
│   648. Input Loses Focus
│   649. Component Disappears After Update
│   650. Nested Component State Is Lost
│   651. Snapshot Verification Fails
│   652. Room Join Is Denied
│   653. Actions Stay Pending
│   654. Outcome Is Unknown
│   655. Reconnect Loops
│   656. Duplicate WebSocket Connections
│   657. Live + SDSPA Navigation Conflicts
│   658. Persistent State Does Not Restore
│   659. Manifest Drift
│
├── ARCHITECTURE
│
│   660. RawNode Live Internals
│   661. LiveRuntime
│   662. LiveComponent
│   663. ComponentRegistry
│   664. LivePropsResolver
│   665. LiveComponentTreeRegistry
│   666. LiveViewRenderer
│   667. LiveProtocolRouter
│   668. LiveConnection
│   669. LiveRoomPolicy
│   670. LiveStateStore
│   671. LiveOperationLedger
│   672. LiveActionScheduler
│   673. LiveResumeRegistry
│   674. LiveCluster
│   675. Browser Engine Architecture
│   676. Browser Control Plane Architecture
│
├── COMPLETE EXAMPLES
│
│   677. Counter
│   678. Search
│   679. Contact Form
│   680. Registration Form
│   681. Nested Parent/Child Components
│   682. Sibling Communication
│   683. Realtime Chat
│   684. Presence Dashboard
│   685. Persistent Todo Application
│   686. Multi-Step Wizard
│   687. File Upload Application
│   688. Streaming Activity Feed
│   689. Optimistic UI Application
│   690. Offline-Capable Application
│   691. Collaborative Application
│   692. Markdown Documentation Component
│   693. Full-Page Live Application
│   694. Live + SDSPA Application
│   695. Live + Reactive Hybrid Application
│   696. Multi-Node Redis Live Application
│   697. Production Enterprise Application
│
└── REFERENCE
    │
    698. LiveComponent API
    699. LiveRuntime API
    700. LiveForm API
    701. Live Props API
    702. Action API
    703. Directive Reference
    704. Lifecycle Reference
    705. Component Type Reference
    706. State Policy Reference
    707. Room API
    708. Broadcast API
    709. Persistence API
    710. Protocol Reference
    711. Delivery-State Reference
    712. Browser API
    713. Browser Commands Reference
    714. Offline API
    715. Optimistic API
    716. Upload API
    717. Stream API
    718. Live Studio API
    719. CLI Reference
    720. Configuration Reference
    721. Environment Variable Reference
    722. Events Reference
    723. Metrics Reference
    724. Error Reference
```

This is deliberately larger than a traditional “Live component” manual because the current module has clearly crossed that boundary.

Its server public surface now explicitly exports typed props, the component-tree registry/render session, protocol negotiation and delivery-state concepts, state stores, actions/forms, key-ring snapshot security, clustering, page rendering, and the newer runtime systems.  The runtime itself is composed with an operation ledger, keyed action scheduler, resume registry, props resolver, tree registry, state store, room policy, view renderer, and other services. 

The component lifecycle also deserves considerably more attention than a typical reactive library. `LiveComponent` exposes prop-update hooks, action hooks, render hooks, hydration/dehydration, exception handling, unmount/destruction, nested `child()` rendering, and explicit disposal ownership. 

And I would treat the **browser control plane almost as a major sub-book**. Its current exported architecture contains ownership and component graphs, DOM state, transitions, morph/patch pipelines, Reactive integration, browser commands, request batching, streams, optimistic transactions, offline coordination, cross-tab coordination, forms, uploads, and diagnostics.  The main Live browser engine explicitly says that this control plane composes “ownership, keyed reconciliation, local Reactive state, commands, batching, streams, optimistic/offline coordination, tabs, forms and uploads” while deliberately **not** taking ownership of the physical socket/reconnect loop. 

That separation is one of the architectural ideas I would emphasize heavily:

```text
                         RawNode Live

                    SERVER AUTHORITY
                          │
                ┌─────────┴─────────┐
                │                   │
          LiveComponent         LiveRuntime
                │                   │
        props / state / tree     actions
        lifecycle / views        scheduler
        children / forms         delivery
                │                resume
                └─────────┬─────────┘
                          │
                    Live Protocol
                          │
                 WebSocket / TCP
                          │
──────────────────────── Browser ────────────────────────
                          │
                     Live Engine
                          │
                physical connection
                protocol / actions
                operation journal
                          │
                          ▼
               Browser Control Plane
                          │
          ┌───────────────┼────────────────┐
          │               │                │
       ownership       patches          commands
       component       morphing         batching
       graph           DOM state        streams
          │               │                │
       Reactive       transitions      optimistic
       local state       forms          offline
                                      tabs/uploads
```

Live Studio then sits beside the runtime as its **design, validation, testing, and production control plane**. It has formal definitions for components/forms/pages/layouts/applications, action/tree/ownership/security analyzers, deterministic stories and previews, scenario execution, snapshots, manifests, component fingerprints, and runtime diagnostics.  Its CLI already exposes things such as `live:list`, `live:show`, `live:actions`, `live:props`, `live:listeners`, `live:tree`, `live:variables`, validation/linting, stories, previews, scenarios, snapshots, manifest operations, and dedicated cluster/delivery/scheduler/resume/state diagnostics. 

So the learning progression I would preserve throughout the official docs is:

```text
Understand server authority
        ↓
Build one component
        ↓
Understand state + lifecycle
        ↓
Learn props + views
        ↓
Learn actions + model binding
        ↓
Build forms
        ↓
Compose nested component trees
        ↓
Add rooms + realtime
        ↓
Persist state
        ↓
Understand delivery guarantees
        ↓
Understand scheduling + resumability
        ↓
Cross into the browser runtime
        ↓
Learn ownership + patching
        ↓
Add streams / optimistic / offline / tabs / uploads
        ↓
Build full-page applications
        ↓
Integrate correctly with SDSPA + Reactive
        ↓
Operate and validate through Live Studio
        ↓
Deploy clustered production systems
        ↓
Study internals and API reference
```

That progression also keeps the most sophisticated parts from obscuring how wonderfully simple the beginning can still be:

```js
export default class Counter extends LiveComponent {
  async mount() {
    await super.mount({ count: 0 });
  }

  async increment() {
    this.state.count++;
  }
}
```

A developer can start there and eventually reach **signed distributed server-authoritative component trees with recoverable operation semantics, optimistic/offline browser coordination, multi-tab ownership, streaming, uploads, Redis-backed state, clustering, SDSPA navigation, and deterministic production manifests**—without changing conceptual ecosystems.

That, I think, should be the central story of the RawNode Live documentation.
