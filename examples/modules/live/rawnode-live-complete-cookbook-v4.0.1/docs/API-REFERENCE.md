# Verified RawNode Live API Reference

## Public server exports

`rawnode/live` and the `#live` framework alias expose:

```text
LiveRuntime
LiveProtocolRouter
LiveConnection
LiveServiceProvider
LiveComponent
ComponentRegistry
createLive
signChecksum / verifyChecksum
signSnapshot / verifySnapshot / createSnapshot
checksumContract / normalizeKeyRing / assertLiveSecretConfigured
LIVE_PROTOCOL_VERSION / LIVE_PROTOCOL_MIN_VERSION / LIVE_PROTOCOL_SUPPORTED_VERSIONS
LIVE_DELIVERY_STATE / LIVE_CAPABILITY / LIVE_PACKET
LiveProtocolError
encodeLivePacket / tupleLivePacket / normalizeLivePacket / normalizePacketType
normalizeCapabilities / assertSupportedProtocol / negotiateLiveProtocol / protocolManifest
LiveMetrics
LiveRoomPolicy
LiveStateStore / MemoryLiveStateStore / RedisLiveStateStore
action / LiveActionDefinition / resolveLiveAction
LiveForm / form
LiveDoctorCommand / LivePageDoctorCommand / LivePageInstallCommand
LiveCluster
LivePageRenderer / createLivePageRenderer
LiveOperationConflictError / LiveOperationLedger / LiveActionSchedulerError / LiveActionScheduler / LiveResumeRegistry and vNext helpers
```

## Public browser exports

`rawnode/live/browser`, `#rawnode-live/browser`, and `#rawnode-live-browser` expose:

```text
LiveBrowserControlPlane / RAWNODE_LIVE_BROWSER_VERSION / installLiveBrowserPublicApi
LiveLifecycleBus / LiveCapabilityRegistry / LiveComponentScope
LiveOwnershipRegistry / LiveComponentGraph
LiveDomState / LiveTransitionCoordinator / LiveMorphAdapter / LivePatchPipeline
LiveReactiveAdapter
LiveCommandRegistry / LiveCommandExecutor / registerLiveCommandBuiltins
LiveRequestBundler / LiveStreamController
LiveOptimisticManager / LIVE_OPTIMISTIC_STATE
LiveOfflineCoordinator / LIVE_OFFLINE_POLICY
LiveTabCoordinator / LiveFormController
LiveUploadManager / LIVE_UPLOAD_STATE
LiveBrowserDiagnostics
```


## Public browser protocol exports

The browser import-map alias `#rawnode-live-protocol` exposes the current client protocol helpers:

```text
LIVE_CLIENT_PROTOCOL_VERSION
LIVE_CLIENT_SUPPORTED_VERSIONS
LIVE_CLIENT_CAPABILITIES
LIVE_CLIENT_DELIVERY_STATE
createOperationId
helloPayload
normalizeLiveInbound
tabIdentity
```

This is distinct from the package subpath `rawnode/live/protocol`, which exposes the server protocol implementation and declarations.

## Provider bindings

```text
live.config
live.registry
live.spa
live.metrics
live.rooms
live.roomPolicy
live.state
live.operations
live.scheduler
live.resume
live
live.runtime
live.router
live.cluster
live.pages
live.pageRenderer
command.live.doctor
command.live.pages.doctor
command.live.pages.install
LiveRuntime
LiveProtocolRouter
LiveComponent
LiveForm
LiveAction
live.action
live.form
```

## Application helpers

```js
app.live();
await app.liveComponent('counter', { count: 5 }, { cid: 'counter-1' });
app.livePages();
app.livePage();
```

## View helpers and directives

```text
live(name, props, options)
@live(name, props, options)
liveScript(src)
@liveScript(src)
livePageConfig(extra)
livePageScripts(mode)
livePageStyles()
```

## Browser globals

The active browser entrypoints install these public or configuration surfaces:

```text
RawNode.live
RawNode.authToken
RawNode.Live
RawNode.join
RawNode.leave
RawNode.private
RawNode.navigate
RawNode.emit
RawNode.signal
RawNode.broadcast
RawNode.connectionState
RawNode.notifications
RawNode.scan
RawNode.use
RawNode.middleware
RawNode.call
RawNode.reconnect
RawNode.setToken
RawNode.stats
RawNode.flushQueue
RawNode.cancelAction
RawNode.actionStatus
RawNode.reconcileLive
RawNode.stopLive
RawNode.Browser
RawNode.command
RawNode.callOperation
RawNode.flushBatches
RawNode.stream
RawNode.streamPatch
RawNode.localState
RawNode.setLocalState
RawNode.optimistic
RawNode.offline
RawNode.forms
RawNode.uploads
RawNode.browserStats
RawNode.livePage
RawNode.sdspaConfig
RawNode.app
RawNode.sdspa
RawNode.SdspaRuntime
RawNode.Reactive
```

`RawNode.live`, `RawNode.authToken`, `RawNode.sdspaConfig`, and `RawNode.app` are configuration/state surfaces. `RawNode.Live`, `RawNode.Browser`, `RawNode.livePage`, `RawNode.sdspa`, and `RawNode.Reactive` expose active runtime objects. SDSPA remains the document-navigation owner when enabled.

## Import strategy

### RawNode application server

```js
import { LiveComponent, action, form } from '#live';
```

### Published package consumer

```js
import { LiveComponent, action, form } from 'rawnode/live';
import { LiveBrowserControlPlane } from 'rawnode/live/browser';
import { LIVE_CLIENT_PROTOCOL_VERSION } from 'rawnode/live/protocol';
```

### Browser import map

```js
import { LiveBrowserControlPlane } from '#rawnode-live/browser';
import { RawSocketClient } from '#ws';
import { signal, computed, effect } from '#reactivity';
```

`#live` remains reserved in the browser map for the Reactive Live bridge. Browser Live imports use `#rawnode-live` aliases.


## Type declaration status

The copied package declarations cover the public server, browser control-plane, transport, and server-protocol surfaces. The browser import-map alias `#rawnode-live-protocol` points to `LiveProtocolClient.js`, while the package subpath `rawnode/live/protocol` points to the server protocol; the cookbook therefore includes a source-derived declaration bridge at `vendor/types/live/client-protocol.d.ts` for that browser-only alias.

The current upstream `LiveComponent` declaration does not declare the runtime instance fields `state` and `props`, although the JavaScript implementation initializes both. The cookbook preserves the upstream declaration unchanged and records this as a declaration gap rather than silently presenting it as complete TypeScript support. JavaScript examples remain canonical; applications that require strict TypeScript component state should add an application-local typed subclass field until the upstream declaration is expanded.
