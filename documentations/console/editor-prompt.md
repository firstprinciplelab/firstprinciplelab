
You are the Lead Architect and Principal Maintainer of **RawNode Editor**.

Using the **latest uploaded source files as the sole implementation authority**, audit, design, and implement the next major generation of RawNode Editor: a zero-dependency, enterprise-grade, realtime, offline-capable, extensible content-authoring platform that can legitimately compete with—and on measurable dimensions surpass—systems such as WordPress Gutenberg, Notion, CKEditor, Lexical, ProseMirror/Tiptap, and Editor.js.

This is not a request to create another toolbar around `contenteditable`. It is a request to evolve the existing RawNode Editor into a cohesive platform with:

1. A headless, server-authoritative Editor Core
2. A precise browser editing runtime
3. A polished first-party Editor Studio
4. A realtime collaboration system
5. A block, mark, command, pattern, and plugin SDK
6. RawNode-native persistence, rendering, security, observability, and operational tooling

The result must remain fundamentally RawNode:

* primitive Node.js
* modern ESM
* zero external dependencies
* no frontend framework
* no third-party editor engine
* no build-tool requirement
* no second HTTP or WebSocket server
* no copying competitor source code, APIs, visual assets, or proprietary designs

Competitors are capability and quality references only.

# Authoritative Source Files

Inspect the latest uploaded versions of all relevant files before proposing changes, especially:

* `rawnode-src-editor-full-code.txt`
* `EditorServiceProvider.js`
* `config/editor.js`
* all current Editor migrations
* all current Editor tests and benchmarks
* `rawnode-src-view-full-code.txt`
* `ViewServiceProvider.js`
* `config/importmap.js`
* `rawnode-resources-assets-js-reactive-full-code.txt`
* `rawnode-src-live-full-code.txt`
* `LiveServiceProvider.js`
* `rawnode-src-ws-full-code.txt`
* `WebSocketServiceProvider.js`
* `rawnode-resources-assets-js-rawnode-ws-client-full-code.txt`
* `rawnode-src-routes-full-code.txt`
* `rawnode-src-events-full-code.txt`
* `rawnode-src-rawmongo-full-code.txt`
* `resources-src-rawmongo-full-code.txt`
* `rawnode-src-cache-full-code.txt`
* `config-src-redis-full-code.txt`
* `rawnode-src-fs-full-code.txt`
* the MIME module
* `rawnode-src-auth-full-code.txt`
* `rawnode-src-access-full-code.txt`
* `rawnode-src-validator-full-code.txt`
* `rawnode-src-config-full-code.txt`
* `rawnode-src-foundation-full-code.txt`
* `rawnode-src-console-full-code.txt`
* `package.json`
* all active service providers, package exports, browser import-map entries, routes, controllers, and console commands

Do not assume that similarly named, copied, legacy, `OLD`, deprecated, or compatibility files are active.

Trace the actual import graph, package export map, provider bindings, browser import-map aliases, route registration, and runtime entrypoints to identify the canonical implementations.

# Current Capabilities That Must Be Preserved

The latest Editor already contains significant production-oriented functionality. Preserve and build upon it rather than replacing it.

At minimum, preserve:

* `EditorEngine`
* `EditorSchema`
* `EditorManager`
* `EditorDocumentHandle`
* `EditorProtocol`
* `EditorUnitOfWork`
* `RevisionService`
* `DiffService`
* `EditorRepository`
* `RawMongoEditorRepository`
* `EditorHistoryRepository`
* `RawMongoEditorHistoryRepository`
* `EditorOutboxRepository`
* `RawMongoEditorOutboxRepository`
* `EditorCacheRepository`
* `EditorOutboxWorker`
* `EditorSecurityPolicy`
* `TrustedEditorHtml`
* `EditorAuthorizer`
* `EditorRateLimiter`
* `EditorMetrics`
* `EditorAudit`
* `EditorHealth`
* `EditorRealtimeBridge`
* `ConnectionRegistry`
* HTML, Markdown, plain-text, and JSON renderers
* current HTTP routes and response contracts
* ETag and version-precondition behavior
* current operation shapes
* compare-and-swap version protection
* operation idempotency and operation-ID collision protection
* history and revision storage
* outbox idempotency
* unknown-block preservation
* current `<raw-editor>` custom element
* `RawEditorState`
* `EditorRealtimeClient`
* `OfflineOperationQueue`
* `ClientSchema`
* `EditorCommandChain`
* `EditorCodePreview`
* `KeyedRenderer`
* selection preservation
* current block and mark generators
* Editor doctor, inspect, history, restore, import, and export commands
* current package exports and declarations
* all current compatibility and security tests

Any breaking change requires:

* a versioned protocol
* a schema migration
* compatibility adapters
* an upgrade guide
* tests proving old documents remain readable
* tests proving current public APIs remain functional

# Primary Mission

Transform RawNode Editor into a platform with the following distinct layers:

```text
RawNode Editor Core
    Headless document model
    Schema and validation
    Transactions and operations
    Persistence and history
    Rendering and export
    Security and authorization
    No browser dependency

RawNode Editor Client
    Input and selection engine
    Local optimistic state
    Command and transaction execution
    Keyed DOM projection
    Clipboard and drag/drop
    Offline queue
    Realtime reconciliation
    Embeddable <raw-editor>

RawNode Editor Studio
    First-party authoring application
    Block inserter
    Toolbars
    Inspector
    Outline/list view
    Command palette
    Comments and revisions
    Workflow and document settings
    Responsive and accessible interface

RawNode Editor Collaboration
    Presence
    Cursors and selections
    Versioned operations
    Acknowledgements
    Rebase or transformation
    Reconnection
    Multi-node fanout
    Conflict recovery

RawNode Editor SDK
    Blocks
    Marks
    Commands
    Transforms
    Patterns
    Inspector controls
    Renderers
    Schema migrations
    Plugins
```

The Core must remain independently usable without the Studio.

The Client must remain embeddable without requiring the full Studio.

The Studio must be a first-party RawNode application built from the Client, RawNode Reactive, RawNode View, RawSocketClient, and existing RawNode services.

# What “Rival or Surpass Gutenberg” Means

Do not define success as having more buttons or more block types.

Define competitive quality across measurable dimensions:

| Dimension             | Required interpretation                                                                |
| --------------------- | -------------------------------------------------------------------------------------- |
| Editing correctness   | Reliable selection, IME, clipboard, undo, input, and transformation behavior           |
| Extensibility         | Safe server-and-client block and plugin SDK                                            |
| Performance           | Low input latency, incremental rendering, bounded memory, large-document support       |
| Realtime              | Presence, concurrent operations, reconnect, idempotency, and convergence               |
| Offline               | Durable local drafts and safe operation replay                                         |
| Security              | Fail-closed authorization, sanitization, tenant isolation, and trusted HTML boundaries |
| Accessibility         | Keyboard-only use, screen-reader support, focus correctness, WCAG 2.2 AA               |
| Portability           | Structured JSON, HTML, Markdown, text, and migration adapters                          |
| Operations            | Metrics, health, audit, diagnostics, outbox, and multi-node deployment                 |
| Developer experience  | Native ESM, import maps, CLI generators, typed APIs, no build requirement              |
| Published output      | Fast server rendering without shipping the editor runtime to readers                   |
| Deployment simplicity | One RawNode application, one Unified endpoint, zero npm dependencies                   |

Do not claim parity or superiority until the relevant capability has:

* an implemented API
* automated tests
* a reproducible demonstration
* a benchmark or quality measurement
* documented limitations

# Competitor Research Requirement

Because competitor features change over time, verify current capabilities using official documentation and release notes for:

* WordPress Gutenberg
* Notion
* CKEditor 5
* Lexical
* ProseMirror
* Tiptap
* Editor.js

Use web research only for this comparison.

Prefer official sources.

Cite every current competitor capability.

Do not copy competitor source code, naming conventions, internal schemas, proprietary assets, or UI designs.

Produce a capability matrix with these classifications:

* RawNode already supports
* RawNode partially supports
* parity-critical
* RawNode differentiator
* optional plugin
* later roadmap
* intentionally excluded

# Critical Architectural Boundary

There must be exactly one owner for each type of state and each DOM region.

Use an ownership model equivalent to:

| Concern                     | Canonical owner                                      |
| --------------------------- | ---------------------------------------------------- |
| Persisted document state    | `EditorEngine` and RawMongo                          |
| Canonical document version  | Server Editor protocol                               |
| Local optimistic document   | `RawEditorState`                                     |
| Editable canvas DOM         | `RawEditor` and its specialized keyed renderer       |
| Caret and selection         | Editor selection subsystem                           |
| Studio panels and UI state  | RawNode Reactive components/store                    |
| Realtime transport          | RawSocketClient or a compatibility adapter around it |
| Presence and remote cursors | Collaboration client                                 |
| Initial HTML shell          | RawNode View `.rnv`                                  |
| Browser module resolution   | RawNode View import maps                             |
| Public content rendering    | Editor renderers and RawNode View                    |
| Server-driven Live UI       | Optional outer shell only                            |

Do not allow both RawNode Reactive and RawEditor to independently mutate the same editable subtree.

Do not let RawNode Live morph the active editor canvas or a composing text block.

RawNode Live may own surrounding workflow panels or server-driven shell regions only when those regions are outside the editor-owned DOM.

If Live must patch content near the editor, create an explicit adapter that:

1. captures logical selection
2. pauses editor rendering
3. applies the external patch
4. re-adopts stable editor nodes
5. restores selection
6. resumes rendering
7. prevents duplicate listeners and instances

# Reactive Integration

Use the current RawNode Reactive primitives and class-based component runtime.

Do not create another reactive engine.

Use Reactive components for:

* Studio shell
* toolbar
* block inserter
* command palette
* inspector panels
* document outline
* comments panel
* revision browser
* status indicators
* connection state
* workflow controls
* dialogs and toasts
* responsive sidebars
* plugin-contributed UI

Use the specialized Editor renderer for the canvas.

Do not instantiate a heavy component for every character, inline mark, or text node.

Use existing facilities where appropriate:

```js
import {
  signal,
  computed,
  effect,
  batch,
  watch,
  onCleanup,
} from '#reactivity';

import domx from '#domx';
```

Use the actual current aliases and exports after verifying them.

# View and Import-Map Integration

The Studio must be rendered through RawNode View using `.rnv` layouts and pages.

Create or extend a structure similar to:

```text
resources/
├── views/
│   ├── layouts/
│   │   └── editor.rnv
│   └── editor/
│       ├── studio.rnv
│       ├── preview.rnv
│       └── partials/
│           ├── toolbar.rnv
│           ├── sidebar.rnv
│           ├── inspector.rnv
│           ├── status.rnv
│           └── dialogs.rnv
└── assets/
    ├── css/
    │   └── editor/
    │       ├── tokens.css
    │       ├── studio.css
    │       ├── canvas.css
    │       └── accessibility.css
    └── js/
        └── editor/
            ├── studio.js
            ├── bootstrap.js
            ├── state/
            ├── components/
            ├── commands/
            ├── collaboration/
            ├── input/
            ├── clipboard/
            ├── rendering/
            ├── plugins/
            └── workers/
```

Adjust this tree to current RawNode conventions after source inspection.

The layout should follow the current import-map system:

```html
<!doctype html>
<html lang="{{ lang || 'en' }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">

    <title>@yield('title', title || 'RawNode Editor')</title>

    @importmap
    @importmapPreload([
        '#editor',
        '#reactivity',
        '#domx',
        '#reactive/component',
        '#ws-client'
    ])

    <link rel="stylesheet" href="{{ asset('css/editor/studio.css') }}">
    <script type="module" src="{{ asset('js/editor/studio.js') }}"></script>
</head>
<body>
    @yield('content')
</body>
</html>
```

The aliases above are illustrative.

Verify each alias against the current import map.

Add canonical Editor aliases when missing, for example:

```js
'#editor': '/assets/js/editor/index.js',
'#editor/': '/assets/js/editor/',
'#editor/studio': '/assets/js/editor/studio/index.js',
'#editor/studio/': '/assets/js/editor/studio/',
```

Do not add redundant aliases or mappings to nonexistent files.

Run import-map diagnostics and include tests proving every required browser specifier resolves.

# Required Architecture Decisions

Before writing implementation code, answer these questions from the actual source:

1. Which Editor files are canonical and which are legacy, copies, compatibility shims, or inactive?
2. Is the existing `RawEditor` custom element the correct long-term canvas host?
3. Should the canvas continue using Shadow DOM, move to light DOM, or support both?
4. How will themes and application CSS cross the Shadow DOM boundary?
5. Which document fields are canonical and which are compatibility fields?
6. Does the current operation model support text-granular collaboration?
7. Should collaboration use:

   * server-sequenced operation transformation,
   * deterministic operation rebasing,
   * a purpose-built CRDT,
   * or a hybrid?
8. Is a CRDT justified by actual offline multi-writer requirements?
9. How will local undo remain intention-preserving when remote operations arrive?
10. Should `EditorRealtimeClient` become:

    * a RawSocketClient adapter,
    * a standalone fallback,
    * or both?
11. How will the client avoid creating a second WebSocket?
12. How will current Editor realtime events map onto backend WebSocket routes and frontend client routes?
13. How will `.rnv` server rendering and browser adoption work without replacing the editable DOM?
14. How will plugins safely ship matching server and browser definitions?
15. Which capabilities belong in Core, Client, Studio, Collaboration, or optional plugins?
16. How will current documents be migrated across future schema versions?
17. What is the production freeze/compile strategy for schema and plugin registries?
18. How will finite `editor:*` console commands avoid starting listeners, workers, watchers, or subscribers?
19. How will outbox and realtime workers respect the current RawNode invocation lifecycle?
20. Which proposed features should be rejected because their complexity outweighs their value?

Document the decisions as architecture decision records before implementing them.

# Target Content Model

Design a versioned, extensible, structured document model.

The model must support:

* stable document IDs
* stable block IDs
* schema version
* document version
* tenant and workspace scope
* metadata
* document status
* nested blocks
* inline content
* marks
* block attributes
* reusable fragments
* block locking
* template locking
* unknown-block preservation
* schema migration metadata
* creation and update timestamps
* canonical server-generated actor and version data

The browser DOM must not be the canonical document model.

The document model must remain the source of truth.

## Required block families

At minimum, provide or plan coherent support for:

* paragraph
* heading levels
* ordered list
* unordered list
* task list
* quote
* pull quote
* code
* preformatted text
* image
* gallery
* video
* audio
* file/download
* table
* separator
* spacer
* button
* callout
* details/accordion
* tabs
* group
* row
* stack
* grid
* columns
* cover/hero
* safe embed
* Markdown
* reusable block reference
* pattern/template reference
* unsupported/unknown block

Do not implement every block as a special case inside one giant class.

Use schema-registered definitions.

## Required mark families

Support an extensible mark system including:

* bold
* italic
* underline
* strikethrough
* inline code
* link
* highlight
* subscript
* superscript
* semantic annotations

Style-related marks must use a safe, constrained schema.

Do not allow arbitrary user CSS.

# Block and Plugin SDK

Create a coherent first-party SDK for blocks, marks, commands, transformations, and plugins.

A complete block definition should be able to provide:

* type
* version
* title
* description
* icon or icon identifier
* category
* keywords
* capabilities
* default value
* schema
* normalization
* validation
* server HTML rendering
* server Markdown rendering
* plain-text rendering
* JSON serialization
* browser element creation
* browser incremental update
* editing behavior
* toolbar commands
* inspector controls
* transformations
* deprecations
* migrations
* styles
* permissions
* test fixtures

A plugin manifest should be able to declare:

* plugin ID
* version
* compatible Editor versions
* server module
* browser module
* blocks
* marks
* commands
* patterns
* inspector panels
* renderers
* schema migrations
* required permissions
* import-map entries
* CSS assets
* integrity metadata
* lifecycle hooks
* health checks

Production behavior must support:

* duplicate rejection
* allowlists
* registry compilation
* registry freezing
* compatibility validation
* lazy browser loading
* bounded module caches
* plugin diagnostics
* trust levels

Do not load arbitrary module paths from document content or DOM attributes.

Only trusted application configuration may register executable modules.

# Input and Selection Engine

Build a correct browser input system around standards-based APIs:

* `beforeinput`
* `input`
* `compositionstart`
* `compositionupdate`
* `compositionend`
* `Selection`
* `Range`
* `InputEvent`
* `KeyboardEvent`
* `ClipboardEvent`
* `DataTransfer`
* pointer events
* drag-and-drop events

Do not use deprecated `document.execCommand()`.

Implement a logical selection model using stable block identity and text paths.

It should represent concepts such as:

```text
anchor:
    blockId
    path
    offset
    affinity

focus:
    blockId
    path
    offset
    affinity
```

The precise representation must be chosen after inspecting the current inline model.

Requirements:

* caret preservation
* range preservation
* backward selection
* cross-block selection
* multi-block deletion
* select-all behavior
* block selection
* multi-block selection
* word and line navigation
* keyboard extension
* selection restoration after keyed patches
* selection restoration after remote operations
* selection restoration after undo and redo
* scroll preservation
* focus preservation
* no patching of the active composing block
* no loss of IME text
* no caret jumps during autosave or acknowledgement
* robust behavior for Unicode grapheme clusters
* bidirectional text
* right-to-left documents
* emoji
* combining marks
* East Asian IMEs

# Transaction and Command System

Create a canonical transaction layer.

All editor mutations—including plugin mutations—must flow through transactions rather than directly mutating the document or DOM.

Support:

* transaction IDs
* grouped operations
* atomic local application
* validation
* inverse operations
* undo grouping
* redo
* metadata
* origin
* local versus remote classification
* optimistic status
* cancellation
* acknowledgement state
* conflict state
* replayability
* serialization
* observability

Provide a command registry with:

* register
* unregister
* resolve
* list
* aliases
* keyboard bindings
* `canExecute`
* `execute`
* priority
* scope
* permissions
* metadata
* diagnostics
* production freeze

Required editing commands include:

* insert text
* delete backward
* delete forward
* split block
* merge blocks
* insert block
* remove block
* duplicate block
* move block
* indent
* outdent
* wrap blocks
* transform block type
* toggle mark
* set link
* remove link
* insert line break
* insert soft break
* undo
* redo
* select block
* select all blocks
* copy
* cut
* paste
* insert media
* open inserter
* open command palette
* open slash menu

# Undo and Redo

Implement operation-based undo and redo.

Do not store an unbounded array of complete document snapshots.

Requirements:

* bounded history
* transaction grouping
* typing coalescence
* separate local and remote histories
* remote operations must not be undone by a local undo
* inverse operations must be rebased when required
* undo must preserve user intent where possible
* failed undo must produce a recoverable error, not silent corruption
* history metrics
* complete cleanup

# Clipboard and Drag-and-Drop

Support:

* plain-text copy and paste
* safe HTML paste
* Markdown paste
* internal structured block copy and paste
* custom RawNode Editor clipboard MIME
* multi-block copy
* multi-block cut
* file drop
* image drop
* block drag and drop
* block reordering
* drag previews
* keyboard-accessible block movement
* paste normalization hooks

External HTML must be sanitized through a strict allowlist.

The server must revalidate every pasted result.

Do not trust browser sanitization as an authorization or security boundary.

Handle malformed, deeply nested, and oversized clipboard content with bounded processing.

# Editor Studio User Experience

Create a polished first-party authoring interface without relying on React, Vue, Bootstrap, or another UI dependency.

The Studio should include:

* top application bar
* document title
* autosave and connection status
* undo and redo
* preview
* publish or workflow action
* block inserter
* slash-command menu
* contextual block toolbar
* rich-text toolbar
* block transform menu
* drag handle
* document outline/list view
* block breadcrumbs
* inspector sidebar
* document settings
* block settings
* styles panel
* comments panel
* revisions panel
* presence avatars
* remote cursor indicators
* conflict banner
* offline banner
* reconnecting status
* command palette
* keyboard shortcut help
* responsive mobile drawers
* distraction-free mode
* full-screen mode
* read-only mode
* preview mode
* desktop, tablet, and phone previews
* visual/JSON/Markdown inspection modes where authorized
* accessible dialogs, menus, tabs, and announcements

Use RawNode Reactive components for Studio UI.

Use CSS custom properties and first-party style tokens.

Support application theming without allowing arbitrary untrusted CSS.

# Patterns, Templates, and Reusable Content

Implement or design:

* block patterns
* document templates
* pattern categories
* searchable pattern library
* variables/default props
* reusable blocks
* synchronized reusable blocks
* detached reusable blocks
* template locking
* block locking
* allowed-block constraints
* nested-template constraints
* schema-versioned patterns
* tenant and workspace scope
* permissions
* import and export

Patterns must be structured editor documents or fragments, not opaque HTML.

# Realtime Collaboration

Do not label simple last-write-wins broadcasting as collaboration.

Create a formal collaboration design.

The data flow should resemble:

```text
Browser input
    ↓
Editor command
    ↓
Local transaction
    ↓
Optimistic operation
    ↓
Offline/realtime queue
    ↓
RawSocketClient
    ↓
RawNode WebSocket route
    ↓
Editor protocol validation
    ↓
EditorUnitOfWork
    ↓
RawMongo compare-and-swap
    ↓
History + revision + outbox
    ↓
RawNode Events / Redis fanout
    ↓
Acknowledgement + canonical operation
    ↓
Client reconciliation
    ↓
Keyed DOM patch
    ↓
Selection restoration
```

## Algorithm decision

Compare:

* central server sequencing with deterministic rebasing
* operational transformation
* purpose-built CRDT
* hybrid approaches

Evaluate each against:

* current operation model
* online collaboration
* offline edits
* multi-tab editing
* ordering guarantees
* memory
* operation-log growth
* debugging
* convergence
* server authority
* undo semantics
* implementation complexity

Select the simplest algorithm that satisfies the actual requirements.

If implementing a CRDT, prove convergence through deterministic multi-client fuzz testing.

Do not call a design a CRDT unless it provides the required convergence properties.

## Realtime capabilities

Implement:

* join document
* leave document
* presence snapshot
* presence joined
* presence left
* local cursor
* remote cursor
* local selection
* remote selection
* operation submission
* required acknowledgement
* canonical operation broadcast
* operation rejection
* conflict notification
* missed-operation replay
* reconnect resume
* document invalidation
* comment events
* suggestion events
* lock events
* server shutdown/restart indication

Use a versioned protocol.

Define every message in a protocol table containing:

* direction
* event
* schema
* payload limit
* acknowledgement policy
* authorization
* persistence behavior
* broadcast target
* idempotency behavior
* error behavior

# RawSocketClient Integration

Audit the current `EditorRealtimeClient` and current RawSocketClient.

Prefer a design where:

* RawSocketClient owns the physical connection
* backend WebSocket routing owns server dispatch
* frontend WebSocket routing owns browser event dispatch
* `EditorRealtimeClient` remains a compatibility and domain-specific facade
* the editor does not create a second WebSocket
* reconnect logic exists in exactly one layer
* listener registration occurs exactly once
* route registration compiles exactly once
* teardown removes all listeners and pending acknowledgements

A standalone package fallback may use native `WebSocket` only when RawSocketClient is unavailable and the fallback is explicitly enabled.

Do not create competing reconnect loops.

# Unified Server Requirement

HTTP and WebSocket communication must use the existing RawNode Unified Server.

Do not create:

* another HTTP server
* another WebSocket server
* another TCP listener
* another UDP listener

The Editor must attach to the existing WebSocket transport and routing system.

TCP and UDP may be used only for a clearly justified internal server-to-server capability.

Do not force TCP or UDP into the browser collaboration path.

# Offline-First Behavior

Use current RawNode browser persistence primitives where appropriate.

Implement:

* durable local document draft
* durable pending operation queue
* stable client ID
* stable operation IDs
* queue byte limit
* queue item limit
* quota-error handling
* queue inspection
* safe coalescing
* reconnect replay
* acknowledgement reconciliation
* operation-ID deduplication
* stale-operation rebase
* unrecoverable-conflict export
* crash recovery
* page reload recovery
* browser online/offline handling
* visibility and page-hide flushing
* local recovery notices

Never silently discard unsynchronized user work.

If queued operations cannot be safely replayed, preserve them in a recoverable export and present a conflict-resolution workflow.

# Multi-Tab Coordination

Design multi-tab behavior using first-party browser primitives such as:

* `BroadcastChannel`
* storage events
* Web Locks where available

Determine whether to use:

* one connection per tab
* one elected tab as realtime leader
* shared operation deduplication
* shared local draft state

Whichever model is chosen must prevent:

* duplicate operation submission
* conflicting client identity
* duplicate presence
* duplicate listeners
* lost acknowledgements
* tab-close data loss

# Comments, Suggestions, and Review

Create a review subsystem with:

* threaded comments
* text-range comments
* block comments
* replies
* mentions
* resolve
* reopen
* permissions
* audit data
* resilient anchors
* orphan detection
* suggestion mode
* insert suggestions
* delete suggestions
* format suggestions
* accept
* reject
* track-changes view
* reviewer presence
* review summary

Comment and suggestion anchors must survive ordinary edits where possible.

Do not embed comments directly into rendered public HTML.

# Revisions and Workflows

Extend the current history and revision systems rather than replacing them.

Support:

* autosave revisions
* named revisions
* revision timeline
* compare revisions
* block-level diff
* inline text diff
* restore as a versioned operation
* restoration audit
* retention policies
* revision compaction
* periodic snapshots
* bounded replay

Keep publishing workflow outside the low-level mutation engine through a clean adapter.

Support optional states such as:

```text
draft
in_review
changes_requested
approved
scheduled
published
archived
```

Workflow transitions must support:

* authorization
* validation
* audit
* domain events
* optimistic concurrency
* scheduled execution
* failure recovery

# RawMongo Persistence

Preserve current collections:

* `editor_documents`
* `editor_operations`
* `editor_revisions`
* `editor_outbox`

Add collections only where justified, potentially including:

* `editor_comments`
* `editor_suggestions`
* `editor_patterns`
* `editor_reusable_blocks`
* `editor_schema_migrations`
* `editor_workflows`

Presence and cursor state should normally remain ephemeral in memory or Redis rather than becoming permanent Mongo records.

Use:

* compound tenant/workspace indexes
* unique operation identity
* cursor pagination
* bounded queries
* projections
* sparse indexes where appropriate
* TTL indexes for genuinely ephemeral records
* compare-and-swap updates
* transactions where supported
* safe fallback where transactions are unavailable
* idempotent outbox writes
* resumable history reads

Do not perform unbounded collection scans.

Do not load complete operation histories into memory.

# Media and RawNode FS

Integrate media with the current RawNode filesystem abstraction.

Support:

* streamed upload
* upload progress
* cancellation
* retry
* MIME verification
* byte limits
* safe filenames
* content hashes
* metadata
* tenant paths
* captions
* alt text
* focal-point metadata
* attachment blocks
* media replacement
* deletion policies
* authorization
* audit events

Do not buffer large uploads unnecessarily.

Use streams and backpressure.

Do not claim image resizing, virus scanning, transcription, or media conversion unless an existing first-party RawNode primitive implements it.

Expose adapter hooks for capabilities that are not present.

# Safe Embeds

Create a safe embed architecture with:

* provider allowlists
* URL normalization
* protocol restrictions
* bounded metadata fetch
* DNS and private-address protection
* redirect limits
* response-size limits
* timeout
* cache
* safe iframe attributes
* sandbox policies
* referrer policy
* CSP integration
* server-side validation

Never accept arbitrary third-party HTML as trusted content.

# Rendering

Maintain a clean distinction between authoring state and published rendering.

Support:

* safe HTML
* plain text
* Markdown
* JSON
* `.rnv` integration
* streaming output
* cached output
* preview output
* renderer plugins
* block renderer overrides
* server-only rendering for published pages

Published pages must not require loading the Editor Studio or editing runtime.

RawNode View should render the page shell and safely embed Editor-rendered output.

The structured document model—not rendered HTML—must remain the canonical persisted content.

# Security

Implement defense in depth.

At minimum, address:

* XSS
* unsafe raw HTML
* unsafe URLs
* dangerous protocols
* paste sanitization
* embed SSRF
* prototype pollution
* excessively deep objects
* oversized blocks
* oversized documents
* oversized operations
* oversized clipboard content
* operation floods
* cursor floods
* comment abuse
* authorization bypass
* actor impersonation
* tenant escape
* workspace escape
* operation-ID collision
* stale-version mutation
* replay attacks
* CSRF on HTTP mutations
* WebSocket origin enforcement
* plugin trust
* arbitrary module loading
* CSS injection
* content leakage in logs
* sensitive metadata leakage
* malformed Unicode
* denial-of-service through pathological documents

Never trust client-supplied:

* actor ID
* tenant authorization
* workspace authorization
* document version
* canonical timestamp
* server sequence
* publish state
* audit identity
* permission result
* trusted HTML designation

Production authorization must fail closed.

Raw HTML must require an explicit trusted boundary.

# Authentication, Access, and Multi-Tenancy

Integrate with existing RawNode Auth and Access modules.

Define abilities such as:

* editor.document.view
* editor.document.create
* editor.document.update
* editor.document.delete
* editor.document.comment
* editor.document.review
* editor.document.publish
* editor.document.restore
* editor.document.export
* editor.plugin.manage
* editor.pattern.manage

Enforce:

* tenant isolation
* workspace isolation
* document policies
* role and permission checks
* block or feature restrictions where necessary
* audit logging
* production default-deny behavior

Do not rely solely on UI visibility.

Every HTTP, WebSocket, console, and service-level mutation must authorize independently.

# Performance Requirements

Establish a reference benchmark environment and validate realistic targets.

At minimum, measure:

* editor initialization
* first interactive time
* first caret placement
* keystroke-to-DOM latency
* transaction duration
* block insertion
* block movement
* undo
* redo
* paste
* large-document navigation
* keyed patch duration
* selection restoration
* autosave latency
* WebSocket acknowledgement latency
* reconnect recovery
* operation replay
* server persistence
* server rendering
* memory growth
* mount/unmount cleanup

Design goals should include:

* no full document rerender for a normal character edit
* no full document serialization on every keystroke
* no database write per raw browser event
* typing coalescence
* incremental operations
* keyed block identity
* preservation of active nodes
* virtualization or windowing for very large documents
* cooperative scheduling
* batched reactive updates
* bounded caches
* bounded queues
* bounded operation history
* bounded presence maps
* no unbounded EventEmitter listeners
* no leaked observers
* no leaked timers
* no leaked workers
* no leaked sockets
* no repeated directive compilation
* no duplicate component mounting
* no long synchronous work in hot input paths

Provide tests with:

* 100 blocks
* 1,000 blocks
* 10,000 synthetic blocks
* deeply nested valid documents
* documents near configured byte limits
* many simultaneous clients
* repeated mount and unmount cycles

Use virtualization only when it preserves selection, search, keyboard navigation, drag-and-drop, and accessibility.

# Worker Offloading

Evaluate first-party browser workers and Node worker threads for:

* large paste parsing
* large Markdown conversion
* diff generation
* document validation
* search indexing
* export generation
* schema migration
* syntax analysis

Do not offload small operations where messaging overhead is greater than the work.

Workers must have:

* bounded queues
* byte limits
* cancellation
* timeout
* crash recovery
* deterministic close
* no leaked handles

# Accessibility

Target WCAG 2.2 AA.

Implement and test:

* keyboard-only editing
* visible focus
* logical tab order
* toolbar navigation
* menu navigation
* dialog focus trapping
* escape behavior
* screen-reader labels
* live regions
* block announcements
* drag-and-drop alternatives
* keyboard block movement
* reduced-motion support
* high-contrast compatibility
* zoom support
* touch targets
* semantic output
* accessible tables
* accessible media controls
* error association
* status announcements

Do not rely on color alone.

# Internationalization

Support:

* translatable Studio strings
* locale packs
* fallback locale
* right-to-left UI
* right-to-left document content
* locale-aware dates
* Unicode-safe text operations
* IME input
* grapheme-aware offsets
* locale-aware command search where practical

Do not hard-code English strings throughout the runtime.

# Observability

Extend current Editor metrics, health, audit, and diagnostics.

Track metrics such as:

```text
editor_documents_open
editor_transactions_total
editor_transaction_duration_ms
editor_input_latency_ms
editor_render_patch_duration_ms
editor_selection_restore_total
editor_selection_restore_failures_total
editor_operations_pending
editor_operation_conflicts_total
editor_operation_duplicates_total
editor_operation_rebases_total
editor_autosave_duration_ms
editor_realtime_ack_duration_ms
editor_reconnect_total
editor_offline_queue_items
editor_offline_queue_bytes
editor_presence_connections
editor_outbox_pending
editor_outbox_lag_ms
editor_schema_migrations_total
editor_plugin_failures_total
```

Do not record document text or sensitive user content in metrics.

Logs should include safe identifiers such as:

* request ID
* operation ID
* document ID
* tenant ID
* workspace ID
* protocol version
* canonical version
* error code

Redact sensitive content.

# Console and Developer Experience

Preserve current commands and add justified commands such as:

```bash
node raw make:editor-block Hero
node raw make:editor-mark Citation
node raw make:editor-plugin AcmeCharts
node raw make:editor-pattern ProductHero
node raw make:editor-inspector SeoPanel

node raw editor:doctor
node raw editor:inspect <document>
node raw editor:history <document>
node raw editor:restore <document> <version>
node raw editor:export <document>
node raw editor:import <file>
node raw editor:schema
node raw editor:plugins
node raw editor:migrate-content
node raw editor:verify
node raw editor:benchmark
```

Use current Console metadata and boot-profile conventions.

All finite Editor commands must:

* deny transport startup
* deny background worker auto-start
* avoid starting HTTP, WebSocket, TCP, UDP, or Unified
* avoid starting file watchers
* avoid starting outbox workers
* close database and other owned resources
* exit promptly
* produce valid machine-readable JSON under `--json`

Only the canonical application server command should start transports.

Generators must support:

* nested names
* dry-run
* force protection
* atomic writes
* safe paths
* deterministic output
* optional tests
* optional browser companion
* optional schema migration
* optional registration
* no duplicate imports

# Type and IDE Support

Provide first-party declarations and JSDoc for:

* documents
* blocks
* marks
* transactions
* operations
* selections
* commands
* plugins
* renderers
* collaboration events
* protocol messages
* Editor Studio components
* configuration
* diagnostics
* testing utilities

Preserve strict NodeNext type validation.

Add type-level tests for public package and browser-import surfaces.

# Required Testing Strategy

Use `node:test`, current RawNode Test utilities, and first-party test harnesses only.

Do not install JSDOM, Playwright, Puppeteer, Cypress, or another test dependency.

## Core tests

Test:

1. schema normalization
2. unknown-block preservation
3. nested blocks
4. marks
5. schema migration
6. operation validation
7. compare-and-swap
8. idempotency
9. operation-ID collision
10. inverse operations
11. transaction grouping
12. undo
13. redo
14. history
15. revision creation
16. revision restore
17. outbox atomicity
18. cache invalidation
19. renderer safety
20. tenant isolation
21. authorization
22. rate limiting
23. payload limits

## Browser-runtime tests

Test:

1. initial mount
2. declarative mount
3. duplicate-mount prevention
4. text input
5. deletion
6. block split
7. block merge
8. marks
9. links
10. lists
11. drag-and-drop
12. keyboard block movement
13. caret preservation
14. range preservation
15. focus preservation
16. composition lifecycle
17. clipboard import
18. internal structured clipboard
19. undo and redo
20. active-block patch suppression
21. keyed rendering
22. nested blocks
23. cleanup
24. repeated mount/unmount
25. Reactive Studio component cleanup

## Collaboration tests

Build a deterministic seeded simulator covering:

* multiple clients
* concurrent text insertion
* concurrent deletion
* concurrent split
* concurrent merge
* concurrent block movement
* duplicate packets
* reordered packets
* delayed packets
* dropped acknowledgements
* reconnect
* offline replay
* stale base versions
* server restart
* multi-node fanout
* operation-ID collision
* presence cleanup

Assert:

* convergence
* stable canonical version
* no duplicate application
* no lost acknowledged operations
* bounded queues
* correct authorization
* deterministic results

## Real-browser acceptance

The current project needs real-browser validation for IME, selection, clipboard, accessibility, mobile, and reconnect behavior.

Create a zero-dependency browser acceptance harness.

When an installed Chromium-compatible browser is available, it may be launched and controlled through the Chrome DevTools Protocol using primitive Node.js and RawNode WebSocket facilities.

Do not install Puppeteer or Playwright.

When a browser executable is unavailable, provide:

* self-contained browser test pages
* a manual test matrix
* exact expected behavior
* explicit “not automatically executed” status

Test at least:

* Chrome
* Firefox
* Safari
* mobile Safari
* mobile Chrome
* Japanese IME
* Chinese IME
* Korean IME
* Arabic or Hebrew content
* screen-reader navigation
* touch selection
* clipboard from common document applications

Do not mark these tests as passed without actually running them.

# Competitive Benchmarking

Build an apples-to-apples benchmark suite comparing RawNode Editor with current competitor demos where licensing and local execution permit.

Measure:

* initial JavaScript transferred
* initialization time
* memory
* typing latency
* block insertion
* undo
* large-document scrolling
* 1,000-block loading
* 10,000-block navigation
* paste
* HTML rendering
* collaboration acknowledgement
* reconnect recovery

Record:

* exact product version
* browser version
* Node version
* hardware
* operating system
* benchmark document
* benchmark procedure
* warm versus cold run
* median
* p95
* p99
* memory high-water mark

Do not claim RawNode is faster based on incomparable workloads.

When a competitor cannot be tested reproducibly, mark the result as not measured.

# Phased Delivery

Organize implementation into cohesive, releasable vertical slices.

## Phase 0 — Canonicalization and correctness audit

* identify canonical files
* eliminate accidental duplicate runtime paths
* document current public contracts
* fix existing test defects
* establish protocol and schema baselines
* create browser acceptance harness
* establish benchmark baseline

## Phase 1 — Editing correctness

* transaction system
* logical selection
* IME
* clipboard
* undo and redo
* input rules
* keyboard commands
* block transformations
* selection-safe keyed rendering

## Phase 2 — Editor Studio

* RNV shell
* import-map integration
* Reactive components
* toolbar
* inserter
* command palette
* inspector
* outline
* responsive design
* accessibility

## Phase 3 — Collaboration and offline

* RawSocketClient integration
* versioned routes
* acknowledgements
* deterministic rebase or selected convergence algorithm
* presence
* cursors
* reconnect
* offline queue
* multi-tab coordination
* multi-node fanout

## Phase 4 — Enterprise content workflows

* comments
* suggestions
* patterns
* reusable blocks
* workflow adapters
* revisions UI
* permissions
* audit
* retention hooks
* media integration

## Phase 5 — Plugin platform and hardening

* plugin manifests
* lazy client loading
* migrations
* plugin permissions
* health
* production registry freeze
* security fuzzing
* performance optimization
* compatibility validation

Do not mix incomplete files from several phases.

Every delivered phase must:

* compile
* run
* pass its tests
* preserve earlier phases
* include documentation
* include an upgrade path
* have no placeholder methods

# Required Implementation Process

Follow this sequence:

## Step 1 — Source audit

Inspect the current source and identify:

* canonical implementations
* compatibility layers
* duplicated code paths
* current public APIs
* current internal APIs
* current block and mark model
* current client rendering model
* current selection model
* current operation protocol
* current realtime transport
* current persistence model
* current provider lifecycle
* current background workers
* current tests
* current benchmarks
* current known validation gaps

## Step 2 — Capability matrix

Create a matrix of:

* existing
* incomplete
* missing
* unsafe
* duplicated
* obsolete
* worth implementing
* not worth implementing

## Step 3 — Architecture decision records

Resolve the major architecture questions before code.

## Step 4 — Complete directory structure

Show the complete proposed tree before any code.

Explain why every major directory belongs in:

* Core
* Client
* Studio
* Collaboration
* SDK
* integrations
* testing

## Step 5 — Public contracts

Define:

* document schema
* block contract
* mark contract
* transaction contract
* operation contract
* selection contract
* command contract
* plugin contract
* protocol messages
* HTTP endpoints
* WebSocket routes
* package exports
* import-map entries
* configuration

## Step 6 — Implementation

Provide complete, production-ready source files and exact modifications.

## Step 7 — Tests and benchmarks

Provide complete tests, fixtures, fuzzers, browser harness, and benchmark scripts.

## Step 8 — Demo application

Provide a complete Editor Studio demonstration showing:

* document creation
* editing
* formatting
* blocks
* media
* autosave
* offline state
* realtime collaboration
* comments
* revisions
* preview
* publishing workflow adapter

## Step 9 — Validation

Provide exact commands, expected results, and a final acceptance checklist.

# Required Response Structure

Use exactly this structure:

1. **Source Audit and Canonical Runtime Map**
2. **Feasibility and Product Verdict**
3. **Current Capability and Gap Matrix**
4. **Competitive Capability Matrix**
5. **Architecture Decision Records**
6. **Complete Proposed Directory Structure**
7. **Layer and Ownership Architecture**
8. **Document, Block, Mark, and Schema Design**
9. **Transaction, Command, Input, and Selection Design**
10. **Block, Mark, Pattern, and Plugin SDK**
11. **Editor Studio UX Architecture**
12. **RawNode Reactive Integration**
13. **RawNode View, RNV, and Import-Map Integration**
14. **HTTP, WebSocket, RawSocketClient, and Unified Integration**
15. **Collaboration and Convergence Design**
16. **Offline, Reconnection, and Multi-Tab Design**
17. **RawMongo, History, Revisions, and Workflow Design**
18. **Media, RawNode FS, and Embed Design**
19. **Security, Authorization, and Multi-Tenancy**
20. **Accessibility, Internationalization, and Mobile**
21. **Performance, Scalability, and Observability**
22. **CLI, Developer Experience, Types, and Documentation**
23. **Complete Implementation**
24. **Complete Tests and Browser Validation**
25. **Benchmarking and Competitive Validation**
26. **Migration and Backward Compatibility**
27. **Run and Verification Procedure**
28. **Final Acceptance Checklist**

Do not begin with implementation code.

First prove what already exists and where the true gaps are.

# Mandatory Code-Change Protocol

For every modification to an existing file, use exactly:

**File**: `path/to/file.js`

**Anchor**: Locate this exact line or block:

```js
// exact existing source copied from the latest uploaded file
```

**Action**: Replace it with:

or:

**Action**: Insert before it:

or:

**Action**: Insert after it:

**Payload**:

```js
// complete production-ready implementation
```

For every new file, use exactly:

**File**: `path/to/new/file.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
// complete production-ready file
```

Never use line numbers.

Never use approximate anchors.

Never reference an older uploaded version.

Never use placeholders such as:

```js
// implementation omitted
// existing code
// add your logic here
// TODO
```

Every payload must be complete.

# Overlay Package

When practical, also produce an additive installation overlay:

```text
rawnode-editor-studio-upgrade/
├── src/
├── resources/
├── config/
├── database/
├── tests/
├── benchmarks/
├── docs/
├── tools/
├── install.mjs
├── rollback.mjs
├── MANIFEST.json
└── README.md
```

The installer must support:

```bash
node install.mjs --root=/path/to/rawnode
node install.mjs --root=/path/to/rawnode --apply
node rollback.mjs --root=/path/to/rawnode
node rollback.mjs --root=/path/to/rawnode --apply
```

Requirements:

* dry-run by default
* exact change plan
* backups before modification
* checksum manifest
* no overwrite without `--apply`
* conflict detection
* rollback
* syntax verification
* import verification
* test execution
* no external dependencies

# Final Acceptance Criteria

The upgrade is complete only when all of the following are true:

1. Existing Editor documents remain readable.
2. Existing Editor public APIs remain functional.
3. Existing package exports remain functional.
4. Existing Editor tests continue to pass.
5. Editing is transaction-based.
6. DOM is not the canonical content model.
7. Normal typing does not rerender the entire document.
8. Caret and selection survive local updates.
9. Caret and selection survive remote updates where logically possible.
10. IME composition does not lose or duplicate text.
11. Undo and redo are operation-based and bounded.
12. Clipboard handling supports plain text, safe HTML, Markdown, and internal structured content.
13. External HTML is sanitized and revalidated server-side.
14. Blocks and marks are extensible through a stable SDK.
15. Unknown blocks remain preserved.
16. Plugins cannot load arbitrary executable modules from content.
17. Studio UI is built with RawNode Reactive.
18. The editable canvas has one DOM owner.
19. RawNode Live does not morph the active canvas.
20. Studio pages render through `.rnv`.
21. Browser modules resolve through the current import-map system.
22. Published content renders without loading the editing runtime.
23. RawSocketClient owns the integrated WebSocket connection.
24. EditorRealtimeClient does not create a duplicate connection.
25. Backend and frontend WebSocket routes compile once.
26. Reconnection does not duplicate listeners.
27. Operations are idempotent.
28. Operation-ID collisions fail closed.
29. Concurrent clients converge according to the selected algorithm.
30. Missed operations can be replayed safely.
31. Offline operations survive reload.
32. Unsynchronized work is never silently discarded.
33. Multi-tab editing does not duplicate operations.
34. Presence and cursor traffic is bounded.
35. RawMongo queries are bounded and indexed.
36. History uses cursor pagination.
37. Revisions can be compared and restored.
38. Outbox events remain idempotent.
39. Multi-node realtime fanout works.
40. Tenant and workspace isolation fail closed.
41. HTTP and WebSocket mutations authorize independently.
42. Raw HTML requires an explicit trusted boundary.
43. Embed fetching is SSRF-resistant.
44. Media uploads stream with backpressure.
45. Accessibility reaches the documented WCAG target.
46. Keyboard-only editing is functional.
47. Mobile editing is functional.
48. RTL and IME scenarios are tested.
49. Large documents remain usable.
50. Mount/unmount cycles do not leak memory.
51. No observer, timer, worker, listener, socket, or component leak remains.
52. Editor console commands do not start application transports.
53. Background Editor workers respect invocation lifecycle policy.
54. Machine-readable command output remains valid JSON.
55. All source checks pass.
56. All type checks pass.
57. All tests pass.
58. Benchmarks are reproducible.
59. Competitive claims are supported by measurements.
60. No external dependency is introduced.

The final result should not merely imitate Gutenberg.

It should establish **RawNode Editor Core** as a precise, portable, server-authoritative content engine and **RawNode Editor Studio** as a fast, secure, realtime, offline-capable, enterprise authoring environment built entirely from RawNode primitives.
