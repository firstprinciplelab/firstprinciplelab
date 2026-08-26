# RawNode Live Event Reference

## Scope and guarantees

This document inventories the current source-visible Live server, browser control-plane, transport-adapter, and document lifecycle events. It does not treat protocol packets such as `live_action`, `ack`, and `live_response` as lifecycle events; those are documented in the protocol examples.

Delivery classifications are source-derived ownership categories:

- `in-process-lifecycle-bus`: awaited local listeners; not durable;
- `synchronous-local-document`: browser `CustomEvent`/document dispatch; not replayed;
- `local-adapter-listener`: RawSocketClient/transport adapter event; tied to the pooled connection;
- `application-event-dispatcher-best-effort`: server application event dispatch; durability depends on the configured Events subsystem, not Live itself.

Every listener must be removed through its returned disposer, component scope, page lifecycle, transport owner release, or runtime shutdown.

## Complete event inventory

| Event | Layer | Phase | Delivery | Emission source and payload expression |
|---|---|---|---|---|
| `backpressure` | transport | state-change | `local-adapter-listener` | `vendor/app/resources/assets/js/live/transport/LiveClientTransport.js` — `else if (event === 'backpressure' \|\| event === 'queue:drop' \|\| event === 'packet:dropped') this._emit('backpressure', args[0]);` |
| `batch:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/batching/LiveRequestBundler.js` — `await this.lifecycle?.emit?.('batch:after', { size: records.length, ok: true });` |
| `batch:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/batching/LiveRequestBundler.js` — `await this.lifecycle?.emit?.('batch:after', { size: records.length, ok: false, error: error?.message \|\| String(error) });` |
| `batch:before` | browser-control-plane | before | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/batching/LiveRequestBundler.js` — `await this.lifecycle?.emit?.('batch:before', { size: records.length });` |
| `browser:closed` | browser-control-plane | teardown | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/browser/LiveBrowserControlPlane.js` — `await this.lifecycle.emit('browser:closed', { reason });` |
| `browser:started` | browser-control-plane | startup | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/browser/LiveBrowserControlPlane.js` — `void this.lifecycle.emit('browser:started', { id: this.id, version: RAWNODE_LIVE_BROWSER_VERSION });` |
| `capability:failed` | browser-control-plane | failure | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/runtime/LiveCapabilityRegistry.js` — `void this.lifecycle?.emit?.('capability:failed', { name: key, error: error?.message \|\| String(error) });` |
| `capability:loaded` | browser-control-plane | startup | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/runtime/LiveCapabilityRegistry.js` — `void this.lifecycle?.emit?.('capability:loaded', { name: key });` |
| `close` | transport | state-change | `local-adapter-listener` | `vendor/app/resources/assets/js/live/transport/LiveClientTransport.js` — `this._emit('close', event);` |
| `command:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` — `await this.lifecycle?.emit?.('command:after', { name: command.name, componentId: context.componentId \|\| null, ok: true });` |
| `command:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` — `await this.lifecycle?.emit?.('command:after', { name: command.name, componentId: context.componentId \|\| null, ok: false, error: error?.message \|\| String(error) });` |
| `command:before` | browser-control-plane | before | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/commands/LiveCommandExecutor.js` — `await this.lifecycle?.emit?.('command:before', { name: command.name, componentId: context.componentId \|\| null });` |
| `component:adopted` | browser-control-plane | startup | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/ownership/LiveComponentGraph.js` — `void this.lifecycle?.emit?.('component:adopted', { componentId: id, name: record.name });` |
| `component:removed` | browser-control-plane | teardown | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/ownership/LiveComponentGraph.js` — `void this.lifecycle?.emit?.('component:removed', { componentId: record.id, reason });` |
| `connected` | browser-control-plane | startup | `synchronous-local-document` | `reference/browser/live.js` — `this._dispatch("connected");` |
| `disconnected` | browser-control-plane | state-change | `synchronous-local-document` | `reference/browser/live.js` — `this._dispatch("disconnected");` |
| `error` | browser-control-plane | failure | `synchronous-local-document` | `reference/browser/live.js` — `this._dispatch("error", err);` |
| `error` | transport | failure | `local-adapter-listener` | `vendor/app/resources/assets/js/live/transport/LiveClientTransport.js` — `_handleError(event) { this._emit('error', event); }` |
| `error` | browser-control-plane | failure | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` — `this.emit('error', error);` |
| `form:submit:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/forms/LiveFormController.js` — `await this.lifecycle?.emit?.('form:submit:after', { formId: record.id, ok: true });` |
| `form:submit:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/forms/LiveFormController.js` — `await this.lifecycle?.emit?.('form:submit:after', { formId: record.id, ok: false, error: error?.message \|\| String(error) });` |
| `form:submit:before` | browser-control-plane | before | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/forms/LiveFormController.js` — `await this.lifecycle?.emit?.('form:submit:before', { formId: record.id, componentId: record.componentId });` |
| `live:hello` | transport | state-change | `local-adapter-listener` | `vendor/app/resources/assets/js/live/transport/LiveClientTransport.js` — `this.emit('live:hello', helloPayload({` |
| `live:ready` | server | startup | `application-event-dispatcher-best-effort` | `vendor/rawnode-live/server/src/LiveServiceProvider.js` — `safeResolve(app, 'events')?.dispatch?.('live:ready', runtime.health());` |
| `live:stopped` | server | teardown | `application-event-dispatcher-best-effort` | `vendor/rawnode-live/server/src/LiveServiceProvider.js` — `safeResolve(this.app, 'events')?.dispatch?.('live:stopped');` |
| `offline:offline` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/offline/LiveOfflineCoordinator.js` — `const offline = () => { this.online = false; void this.lifecycle?.emit?.('offline:offline', { queued: this.entries.size }); };` |
| `offline:online` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/offline/LiveOfflineCoordinator.js` — `const online = () => { this.online = true; void this.lifecycle?.emit?.('offline:online', { queued: this.entries.size }); };` |
| `offline:queued` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/offline/LiveOfflineCoordinator.js` — `void this.lifecycle?.emit?.('offline:queued', record);` |
| `offline:reconciled` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/offline/LiveOfflineCoordinator.js` — `void this.lifecycle?.emit?.('offline:reconciled', { replayed, retained: this.entries.size });` |
| `open` | transport | startup | `local-adapter-listener` | `vendor/app/resources/assets/js/live/transport/LiveClientTransport.js` — `this._emit('open');` |
| `optimistic:began` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/optimistic/LiveOptimisticManager.js` — `await this.lifecycle?.emit?.('optimistic:began', publicRecord(transaction));` |
| `optimistic:committed` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/optimistic/LiveOptimisticManager.js` — `await this.lifecycle?.emit?.('optimistic:committed', publicRecord(transaction));` |
| `optimistic:rolled-back` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/optimistic/LiveOptimisticManager.js` — `await this.lifecycle?.emit?.('optimistic:rolled-back', publicRecord(transaction));` |
| `patch:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/patches/LivePatchPipeline.js` — `await this.lifecycle?.emit?.('patch:after', { componentId: record.id, revision: record.revision, sequence, durationMs, bytes }, { clone: false });` |
| `patch:before` | browser-control-plane | before | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/patches/LivePatchPipeline.js` — `await this.lifecycle?.emit?.('patch:before', { componentId: record.id, revision: record.revision, sequence, bytes }, { clone: false });` |
| `patch:dom:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/patches/LiveMorphAdapter.js` — `await this.lifecycle?.emit?.('patch:dom:after', { root, componentId: options.componentId \|\| null, durationMs: now() - started }, { clone: false });` |
| `patch:dom:before` | browser-control-plane | before | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/patches/LiveMorphAdapter.js` — `await this.lifecycle?.emit?.('patch:dom:before', { root, componentId: options.componentId \|\| null }, { clone: false });` |
| `queued` | transport | state-change | `local-adapter-listener` | `vendor/app/resources/assets/js/live/transport/LiveClientTransport.js` — `if (event === 'queue') this._emit('queued', args[0]);` |
| `raw:after-update` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:after-update", { detail: { component: updated, response, cid } }));` |
| `raw:after-update` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:after-update", { detail: { component: next, response, cid } }));` |
| `raw:before-update` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:before-update", { detail: { component, response, cid } }));` |
| `raw:connected` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:connected"));` |
| `raw:disconnected` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:disconnected"));` |
| `raw:live-page:stopped` | document | teardown | `synchronous-local-document` | `reference/browser/rawnode-live-page.js` — `D.dispatchEvent(new CustomEvent('raw:live-page:stopped', {` |
| `raw:live-page:stopped` | server | teardown | `synchronous-local-document` | `vendor/rawnode-live/server/src/console/LivePageInstallCommand.js` — `D.dispatchEvent(new CustomEvent('raw:live-page:stopped', {` |
| `raw:page` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `// new CustomEvent("raw:page", { detail: { url: window.location.href, container: target } })` |
| `raw:page` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `new CustomEvent("raw:page", { detail: { url: window.location.href, container: target } })` |
| `raw:updated` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:updated", { detail: { component: regionEl } }));` |
| `raw:updated` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `// document.dispatchEvent(new CustomEvent("raw:updated", { detail: { component: target } }));` |
| `raw:updated` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:updated", { detail: { component: target } }));` |
| `raw:updated` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:updated", { detail: { component: updated } }));` |
| `raw:updated` | document | state-change | `synchronous-local-document` | `reference/browser/live.js` — `document.dispatchEvent(new CustomEvent("raw:updated", { detail: { component: next } }));` |
| `raw:updated` | document | state-change | `synchronous-local-document` | `reference/browser/rawnode-live-page.js` — `D.dispatchEvent(new CustomEvent('raw:updated', {` |
| `raw:updated` | server | state-change | `synchronous-local-document` | `vendor/rawnode-live/server/src/console/LivePageInstallCommand.js` — `D.dispatchEvent(new CustomEvent('raw:updated', {` |
| `reactive:attached` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/reactive/LiveReactiveAdapter.js` — `await this.lifecycle?.emit?.('reactive:attached', { componentId });` |
| `reactive:detached` | browser-control-plane | teardown | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/reactive/LiveReactiveAdapter.js` — `void this.lifecycle?.emit?.('reactive:detached', { componentId: id });` |
| `stream:after` | browser-control-plane | after | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/streams/LiveStreamController.js` — `await this.lifecycle?.emit?.('stream:after', { name, componentId: record.componentId, count: operations.length });` |
| `stream:before` | browser-control-plane | before | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/streams/LiveStreamController.js` — `await this.lifecycle?.emit?.('stream:before', { name, componentId: record.componentId, count: operations.length });` |
| `tabs:event` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/tabs/LiveTabCoordinator.js` — `if (message.type === 'event') void this.lifecycle?.emit?.('tabs:event', message.payload \|\| {});` |
| `upload:complete` | browser-control-plane | state-change | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` — `await this.manager.lifecycle?.emit?.('upload:complete', this.snapshot());` |
| `upload:created` | browser-control-plane | startup | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` — `void this.lifecycle?.emit?.('upload:created', task.snapshot());` |
| `upload:failed` | browser-control-plane | failure | `in-process-lifecycle-bus` | `vendor/app/resources/assets/js/live/uploads/LiveUploadManager.js` — `await this.manager.lifecycle?.emit?.('upload:failed', { ...this.snapshot(), error: error?.message \|\| String(error) });` |

## Redaction

Event payloads must not contain Live secrets, signatures, cookies, authorization headers, raw upload grants, or unbounded user data. Tenant and user identifiers should be included only when required for routing or audit and should not be used as unbounded metric labels.

## Cleanup validation

The lifecycle and shutdown examples verify that browser scopes, tab coordination, upload tasks, scheduler work, operation ledgers, resume registries, cluster subscriptions, and the Live runtime close deterministically. Native-browser listener/observer cleanup still requires the procedures in `BROWSER-VALIDATION.md`.
