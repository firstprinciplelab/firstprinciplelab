'use strict';

import { LiveLifecycleBus } from '../runtime/LiveLifecycleBus.js';
import { LiveCapabilityRegistry } from '../runtime/LiveCapabilityRegistry.js';
import { LiveComponentScope } from '../runtime/LiveComponentScope.js';
import { LiveOwnershipRegistry } from '../ownership/LiveOwnershipRegistry.js';
import { LiveComponentGraph } from '../ownership/LiveComponentGraph.js';
import { LiveDomState } from '../state/LiveDomState.js';
import { LiveTransitionCoordinator } from '../transitions/LiveTransitionCoordinator.js';
import { LiveMorphAdapter } from '../patches/LiveMorphAdapter.js';
import { LivePatchPipeline } from '../patches/LivePatchPipeline.js';
import { LiveReactiveAdapter } from '../reactive/LiveReactiveAdapter.js';
import { LiveCommandRegistry } from '../commands/LiveCommandRegistry.js';
import { LiveCommandExecutor } from '../commands/LiveCommandExecutor.js';
import { registerLiveCommandBuiltins } from '../commands/builtins.js';
import { LiveBrowserDiagnostics } from '../diagnostics/LiveBrowserDiagnostics.js';
import { LiveRequestBundler } from '../batching/LiveRequestBundler.js';
import { LiveStreamController } from '../streams/LiveStreamController.js';
import { LiveOptimisticManager } from '../optimistic/LiveOptimisticManager.js';
import { LiveOfflineCoordinator } from '../offline/LiveOfflineCoordinator.js';
import { LiveTabCoordinator } from '../tabs/LiveTabCoordinator.js';
import { LiveFormController } from '../forms/LiveFormController.js';
import { LiveUploadManager } from '../uploads/LiveUploadManager.js';
import { cloneBounded, randomId } from '../shared/safe.js';

export const RAWNODE_LIVE_BROWSER_VERSION = '5.0.0';

export class LiveBrowserControlPlane {
  constructor(options = {}) {
    this.engine = options.engine || null;
    this.config = options.config || this.engine?.config?.browser || Object.create(null);
    this.rootScope = new LiveComponentScope({ id: options.id || 'rawnode-live-browser-v5' });
    this.lifecycle = options.lifecycle || new LiveLifecycleBus(this.config.lifecycle || {});
    this.diagnostics = options.diagnostics || new LiveBrowserDiagnostics(this.config.diagnostics || {});
    this.capabilities = options.capabilities || new LiveCapabilityRegistry({ ...this.config.capabilities, lifecycle: this.lifecycle });
    defineCapabilities(this.capabilities);
    this.ownership = new LiveOwnershipRegistry({ ...this.config.ownership, lifecycle: this.lifecycle });
    this.graph = new LiveComponentGraph({ ...(this.config.tree || {}), ownership: this.ownership, lifecycle: this.lifecycle, rootScope: this.rootScope });
    this.domState = new LiveDomState(this.config.domState || {});
    this.transitions = new LiveTransitionCoordinator({ ...this.config.transitions, lifecycle: this.lifecycle });
    this.morph = new LiveMorphAdapter({ ...this.config.patches, ownership: this.ownership, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    this.patches = new LivePatchPipeline({ ...this.config.patches, graph: this.graph, ownership: this.ownership, domState: this.domState, transitions: this.transitions, morph: this.morph, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    this.reactive = new LiveReactiveAdapter({ capabilities: this.capabilities, graph: this.graph, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    this.commands = new LiveCommandRegistry(this.config.commands || {});
    this.commandExecutor = new LiveCommandExecutor({ ...this.config.commands, registry: this.commands, ownership: this.ownership, graph: this.graph, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    registerLiveCommandBuiltins(this.commands, { engine: this.engine, reactive: this.reactive, transitions: this.transitions });
    this.optimistic = new LiveOptimisticManager({ ...this.config.optimistic, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    this.offline = new LiveOfflineCoordinator({ ...this.config.offline, lifecycle: this.lifecycle, diagnostics: this.diagnostics, optimistic: this.optimistic });
    this.tabs = new LiveTabCoordinator({ ...this.config.tabs, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    this.streams = new LiveStreamController({ ...this.config.streams, graph: this.graph, ownership: this.ownership, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    this.forms = new LiveFormController({ ...this.config.forms, engine: this.engine, graph: this.graph, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    this.uploads = new LiveUploadManager({ ...this.config.uploads, engine: this.engine, lifecycle: this.lifecycle, diagnostics: this.diagnostics });
    this.batches = new LiveRequestBundler({
      ...this.config.batching,
      lifecycle: this.lifecycle,
      diagnostics: this.diagnostics,
      supportsBatch: () => this.supports('action-batching'),
      sendBatch: async (payload) => {
        const admitted = this.engine?._send?.(['live_batch', payload]);
        if (!admitted) throw Object.assign(new Error('Live transport did not admit the batch.'), { code: 'LIVE_BATCH_NOT_ADMITTED', delivery: 'notAdmitted' });
        return { batchId: payload.batchId, operations: payload.operations.map((operation) => ({ operationId: operation.operationId, status: 'queued' })) };
      },
      sendOne: async (operation, requestOptions) => this.engine?.call?.(operation.component || operation.componentId, operation.action, operation.params || [], { ...requestOptions, operationId: operation.operationId }),
    });
    this.started = false;
    this.closed = false;
    this.listeners = [];
    this.processedResponses = new WeakSet();
    this.id = randomId('browser-plane');
  }

  start(root = globalThis.document) {
    if (this.started || this.closed) return this;
    this.started = true;
    this.domState.start(root?.ownerDocument || root || globalThis.document);
    this.ownership.scan(root);
    this.graph.scan(root);
    this.tabs.start();
    this.offline.start();
    this.listen(root?.ownerDocument || root || globalThis.document, 'raw:updated', (event) => {
      const target = event?.detail?.component || root;
      this.ownership.scan(target);
      this.graph.scan(target);
      this.graph.prune();
    });
    this.listen(root?.ownerDocument || root || globalThis.document, 'raw:live:connected', () => {
      this.offline.online = true;
      void this.reconcileOffline();
    });
    void this.capabilities.loadEager({ controlPlane: this });
    void this.lifecycle.emit('browser:started', { id: this.id, version: RAWNODE_LIVE_BROWSER_VERSION });
    this.diagnostics.record('browser:started', { id: this.id, version: RAWNODE_LIVE_BROWSER_VERSION });
    return this;
  }

  listen(target, event, listener, options = undefined) {
    target?.addEventListener?.(event, listener, options);
    this.listeners.push([target, event, listener, options]);
  }

  supports(capability) {
    const values = this.engine?.ws?.capabilities || this.engine?.config?.protocol?.capabilities || [];
    return Array.isArray(values) ? values.includes(capability) : values instanceof Set ? values.has(capability) : false;
  }

  actionTreePayload(component, options = {}) {
    const record = this.graph.resolve(component);
    if (!record?.treeId) return Object.create(null);
    return this.graph.actionMetadata(record, {
      maxNodes: options.maxNodes ?? this.config.tree?.maxSnapshotNodes,
      maxBytes: options.maxBytes ?? this.config.tree?.maxSnapshotBytes,
    });
  }

  async applyComponentResponse(component, response = {}, componentId = null) {
    const record = this.graph.get(componentId) || this.graph.resolve(component) || this.graph.adopt(component, { id: componentId });
    if (!record) return component;
    const result = await this.patches.apply({
      root: record.root,
      componentId: record.id,
      html: response.html,
      revision: response.componentRevision ?? response.revision ?? response.snapshot?.componentRevision ?? response.snapshot?.rev ?? response.data?.rev,
      baseRevision: response.baseRevision,
      sequence: response.responseSequence,
      snapshot: response.snapshot,
      data: response.data,
    });
    const nextRoot = result.root || record.root;
    this.graph.scan(nextRoot);
    this.graph.updateMetadata(record.id, {
      treeId: response.treeId ?? response.snapshot?.treeId,
      rootId: response.rootId ?? response.snapshot?.rootId,
      parentId: response.parentId ?? response.snapshot?.parentId,
      componentKey: response.componentKey ?? response.snapshot?.componentKey,
      treePath: response.treePath ?? response.snapshot?.treePath,
      depth: response.depth ?? response.snapshot?.depth,
      treeGeneration: response.treeGeneration ?? response.snapshot?.treeGeneration,
      componentRevision: response.componentRevision ?? response.snapshot?.componentRevision ?? response.revision,
      propsRevision: response.propsRevision ?? response.snapshot?.propsRevision,
      publicPropsRevision: response.publicPropsRevision ?? response.snapshot?.publicPropsRevision,
      stateRevision: response.stateRevision ?? response.snapshot?.stateRevision,
      renderRevision: response.renderRevision ?? response.snapshot?.renderRevision,
    });
    if (response.data) this.reactive.project(record.id, response.data);
    await this.applyChildOperations(response.childOperations || [], {
      response,
      componentId: record.id,
      root: nextRoot,
    });
    await this.processResponse(response, { componentId: record.id, root: nextRoot });
    return nextRoot;
  }

  async applyChildOperations(operations = [], context = {}) {
    if (!Array.isArray(operations) || operations.length === 0) return [];
    const maxOperations = Number(this.config.tree?.maxChildOperations) || 512;
    if (operations.length > maxOperations) {
      throw Object.assign(new Error('Live child operation count exceeds the browser limit.'), {
        code: 'LIVE_TREE_OPERATION_LIMIT',
        details: { count: operations.length, max: maxOperations },
      });
    }
    const results = [];
    for (const operation of operations) results.push(await this.applyChildOperation(operation, context));
    return results;
  }

  async applyChildOperation(operation = {}, context = {}) {
    const componentId = String(operation.componentId || '');
    if (!componentId) {
      throw Object.assign(new Error('Live child operation requires a component identity.'), {
        code: 'LIVE_TREE_OPERATION_COMPONENT_REQUIRED',
      });
    }

    if (operation.type === 'remove') {
      const record = this.graph.get(componentId);
      if (!record) return { skipped: true, reason: 'component-missing', componentId };
      await this.transitions.leave(record.root, { reason: 'server-child-removed' }).catch(() => false);
      try { record.root?.remove?.(); } catch {}
      await this.graph.remove(record, 'server-child-removed');
      this.diagnostics.inc?.('child_remove_total');
      await this.lifecycle.emit('component:child:removed', { componentId, operation }, { clone: false });
      return { removed: true, componentId };
    }

    if (operation.type !== 'replace') {
      throw Object.assign(new Error(`Unsupported Live child operation: ${operation.type || 'unknown'}`), {
        code: 'LIVE_TREE_OPERATION_UNSUPPORTED',
        details: { componentId, type: operation.type || null },
      });
    }

    let record = this.graph.get(componentId);
    if (!record) {
      const root = globalThis.document?.querySelector?.(`[data-rn-cid="${escapeSelector(componentId)}"]`);
      if (root) record = this.graph.adopt(root);
    }
    if (!record) {
      this.diagnostics.record?.('child:replace:missing', { componentId, parentId: operation.parentId || null });
      return { skipped: true, reason: 'component-missing', componentId };
    }

    const result = await this.patches.apply({
      root: record.root,
      componentId,
      html: operation.html,
      revision: operation.componentRevision ?? operation.revision ?? operation.snapshot?.componentRevision,
      sequence: context.response?.responseSequence,
      snapshot: operation.snapshot,
      data: operation.data,
    });
    const nextRoot = result.root || record.root;
    this.graph.scan(nextRoot);
    this.graph.updateMetadata(componentId, operation);
    if (operation.data) this.reactive.project(componentId, operation.data);
    this.diagnostics.inc?.('child_replace_total');
    await this.lifecycle.emit('component:child:replaced', { componentId, operation, root: nextRoot }, { clone: false });
    return { ...result, replaced: true, componentId, root: nextRoot };
  }

  async processResponse(response = {}, context = {}) {
    if (response && typeof response === 'object') {
      if (this.processedResponses.has(response)) return response;
      this.processedResponses.add(response);
    }
    const operationId = response.operationId || response.actionId;
    if (operationId) {
      if (response.status === 'rejected' || response.errors?.length) await this.optimistic.rollback(operationId, response.errors?.[0] || response.error).catch(() => {});
      else await this.optimistic.commit(operationId, response).catch(() => {});
      this.tabs.release(operationId);
      this.offline.remove(operationId);
    }
    for (const event of response.events || []) {
      if (!event || typeof event !== 'object') continue;
      if (event.event === 'browser:commands' || event.event === 'live:commands') await this.commandExecutor.execute(event.data?.commands || event.data || [], context);
      if (event.event === 'live:stream' || event.event === 'stream:patch' || event.event === 'stream') await this.streams.apply(event.data || {}, context);
      if (event.event === 'form:errors') this.forms.setErrors(event.data?.form || 'form', event.data?.errors || {}, context.componentId);
    }
    return response;
  }

  callOperation(component, action, params = [], options = {}) {
    const record = typeof component === 'string' ? this.graph.get(component) : this.graph.resolve(component);
    const operationId = options.operationId || randomId('live-action');
    const operation = {
      operationId,
      component: record?.root || component,
      componentId: record?.id || (typeof component === 'string' ? component : null),
      action: String(action),
      params: cloneBounded(params, { maxBytes: options.maxBytes || 256 * 1024 }),
      baseRevision: record?.revision ?? null,
      idempotent: options.idempotent === true,
      offlinePolicy: options.offlinePolicy || 'reject',
    };
    if (!this.tabs.claim(operationId)) return Promise.resolve({ status: 'claimed-by-another-tab', operationId });
    const offline = this.offline.admit(operation, { policy: operation.offlinePolicy, idempotent: operation.idempotent });
    if (offline.queued || offline.local) return Promise.resolve({ operationId, ...offline });
    if (options.optimistic) void this.optimistic.begin({ operationId, componentId: operation.componentId, baseRevision: operation.baseRevision, ...options.optimistic });
    if (options.batch === false) return Promise.resolve(this.engine?.call?.(operation.component, operation.action, operation.params, { ...options, operationId }));
    return this.batches.enqueue(operation, options.batch || options);
  }

  async reconcileOffline() {
    return await this.offline.reconcile({
      status: async (operationId) => this.engine?.actionStatus?.(operationId, { includeResult: true }),
      replay: async (record) => this.engine?.call?.(record.componentId, record.action, record.params, { operationId: record.operationId }),
    });
  }

  localState(component) { return this.reactive.localState(component); }
  setLocalState(component, path, value) { return this.reactive.setLocalState(component, path, value); }
  command(commands, context = {}) { return this.commandExecutor.execute(commands, context); }
  stream(name, component = null) { const record = component ? this.graph.resolve(component) : null; return this.streams.resolve(name, { componentId: record?.id, root: record?.root }); }
  streamPatch(message, context = {}) { return this.streams.apply(message, context); }
  flushBatches(options = {}) { return this.batches.flush(options); }

  stats(options = {}) {
    return {
      version: RAWNODE_LIVE_BROWSER_VERSION,
      started: this.started,
      closed: this.closed,
      capabilities: this.capabilities.snapshot(),
      components: this.graph.snapshot(),
      ownership: this.ownership.snapshot(),
      streams: this.streams.snapshot(),
      optimistic: this.optimistic.snapshot(),
      offline: this.offline.snapshot(),
      tabs: this.tabs.snapshot(),
      forms: this.forms.snapshot(),
      uploads: this.uploads.snapshot(),
      batching: this.batches.snapshot(),
      diagnostics: this.diagnostics.snapshot(options),
    };
  }

  async close(reason = 'browser-control-plane-closed') {
    if (this.closed) return;
    this.closed = true;
    for (const [target, event, listener, options] of this.listeners.splice(0)) target?.removeEventListener?.(event, listener, options);
    this.batches.close(reason);
    this.uploads.close();
    this.forms.close();
    this.streams.close();
    this.offline.close();
    this.tabs.close();
    await this.optimistic.close();
    this.reactive.close();
    this.patches.close();
    this.transitions.close();
    this.domState.close();
    await this.graph.close();
    this.ownership.close();
    this.commandExecutor.close();
    this.commands.close();
    await this.capabilities.close().catch(() => {});
    await this.lifecycle.emit('browser:closed', { reason });
    this.lifecycle.close();
    this.diagnostics.close();
  }
}

function defineCapabilities(registry) {
  const definitions = {
    reactivity: () => import('#reactivity'),
    directives: () => import('#directives'),
    'reactive-live-dom': () => import('#reactive-live-dom'),
    cache: () => import('#create-cache'),
    'cache-observer': () => import('#cache-observer'),
    'offline-queue': () => import('#offline-queue'),
    persistence: () => import('#persistenceidb'),
  };
  for (const [name, loader] of Object.entries(definitions)) if (!registry.has(name)) registry.define(name, loader);
}

export function installLiveBrowserPublicApi(RawNode, plane) {
  if (!RawNode || !plane) return plane;
  RawNode.Browser = plane;
  RawNode.command = (commands, context) => plane.command(commands, context);
  RawNode.callOperation = (component, action, params, options) => plane.callOperation(component, action, params, options);
  RawNode.flushBatches = (options) => plane.flushBatches(options);
  RawNode.stream = (name, component) => plane.stream(name, component);
  RawNode.streamPatch = (message, context) => plane.streamPatch(message, context);
  RawNode.localState = (component) => plane.localState(component);
  RawNode.setLocalState = (component, path, value) => plane.setLocalState(component, path, value);
  RawNode.optimistic = plane.optimistic;
  RawNode.offline = plane.offline;
  RawNode.forms = plane.forms;
  RawNode.uploads = plane.uploads;
  RawNode.browserStats = (options) => plane.stats(options);
  RawNode.liveTree = (component) => component ? plane.graph.resolve(component) : plane.graph.snapshot();
  return plane;
}

function escapeSelector(value) {
  return globalThis.CSS?.escape ? CSS.escape(String(value)) : String(value).replace(/[\"\\]/g, '\\$&');
}

export default LiveBrowserControlPlane;
