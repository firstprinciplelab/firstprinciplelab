'use strict';

import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

import PhoneMessageDefinition from './contracts/PhoneMessageDefinition.js';
import PhoneMessageSnapshot from './contracts/PhoneMessageSnapshot.js';
import PhoneMessageRegistry from './registry/PhoneMessageRegistry.js';
import PhoneStoryLoader from './registry/PhoneStoryLoader.js';
import PhoneManifestManager from './registry/PhoneManifestManager.js';
import PhoneDefinitionValidator from './validation/PhoneDefinitionValidator.js';
import PhoneTemplateValidator from './validation/PhoneTemplateValidator.js';
import PhonePolicyValidator from './validation/PhonePolicyValidator.js';
import PhoneLintReport from './validation/PhoneLintReport.js';
import PhoneViewRenderer from './rendering/PhoneViewRenderer.js';
import PhoneSegmentAnalyzer from './rendering/PhoneSegmentAnalyzer.js';
import PhonePreviewManager from './preview/PhonePreviewManager.js';
import PhoneStudioServer from './preview/PhoneStudioServer.js';
import PhoneMessageGenerator from './generation/PhoneMessageGenerator.js';
import PhoneStudioEventBridge from './events/PhoneStudioEventBridge.js';
import PhoneQueueOperations from './operations/PhoneQueueOperations.js';
import PhoneOutboxOperations from './operations/PhoneOutboxOperations.js';
import PhoneSuppressionOperations from './operations/PhoneSuppressionOperations.js';
import PhoneInboundOperations from './operations/PhoneInboundOperations.js';
import PhoneVerificationOperations from './operations/PhoneVerificationOperations.js';
import PhoneMessageTimeline from './operations/PhoneMessageTimeline.js';
import PhoneDeliveryInspector from './operations/PhoneDeliveryInspector.js';
import PhoneCommandGuard from './operations/PhoneCommandGuard.js';
import PhoneMessageSnapshotRepository from './operations/PhoneMessageSnapshotRepository.js';
import PhoneScenarioRunner from './testing/PhoneScenarioRunner.js';
import PhoneSnapshotManager from './testing/PhoneSnapshotManager.js';
import {
  PhoneDefinitionNotFoundError,
  PhoneLiveDeliveryDeniedError,
  PhonePolicyDeniedError,
  PhoneStudioConfigurationError,
} from './errors/PhoneStudioError.js';
import {
  array,
  assertNoSymlinkEscape,
  clone,
  deepMerge,
  ensureInside,
  kebab,
  parseBool,
  parseDuration,
  redact,
  safeError,
  safeResolve,
  sha256,
} from './support/index.js';

const DEFAULTS = Object.freeze({
  enabled: true,
  strict: true,
  discovery: Object.freeze({ discoverOnBoot: false }),
  paths: Object.freeze({
    definitions: 'app/Phone/Messages',
    policies: 'app/Phone/Policies',
    inbound: 'app/Phone/Inbound',
    listeners: 'app/Listeners',
    views: 'resources/views/phone',
    stories: 'resources/phone/stories',
    previews: 'storage/framework/phone/previews',
    manifest: 'storage/framework/phone/manifest.json',
    snapshots: 'tests/Phone/__snapshots__',
    messageSnapshots: 'storage/framework/phone/messages',
    tests: 'tests/Phone',
  }),
  limits: Object.freeze({
    maxVariableBytes: 256 * 1024,
    maxBodyBytes: 64 * 1024,
    maxSegments: 20,
    warnSegments: 3,
    renderTimeoutMs: 10_000,
    batchConcurrency: 4,
    batchMaxRecipients: 10_000,
  }),
  rendering: Object.freeze({ namespace: 'phone' }),
  persistence: Object.freeze({ messageSnapshots: Object.freeze({ driver: 'filesystem', collection: 'phone_message_snapshots' }) }),
  recipientHashSecret: '',
  cli: Object.freeze({
    sendEnabled: false,
    liveEnabled: false,
    allowedRecipients: [],
    allowedPrefixes: [],
    allowedProviders: ['fake', 'log', 'null'],
    requireIdempotency: true,
    requireReason: true,
  }),
  studio: Object.freeze({ host: '127.0.0.1', port: 0, requireToken: true }),
});

export class PhoneStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || this.app?.basePath || process.cwd());
    this.logger = options.logger || safeResolve(this.app, 'logger', console) || console;
    this.config = normalizeConfig(options.config || {});
    this.managerResolver = options.managerResolver || (() => safeResolve(this.app, 'phone.manager', null));
    this.runtimeResolver = options.runtimeResolver || (() => safeResolve(this.app, 'phone.runtime', null));
    this.viewResolver = options.viewResolver || (() => safeResolve(this.app, 'view', null));
    this.eventsResolver = options.eventsResolver || (() => safeResolve(this.app, 'events', null));
    this.phoneManager = options.phoneManager || null;
    this.phoneRuntime = options.phoneRuntime || null;
    this.PhoneMessage = options.PhoneMessage || null;
    this.EncodingDetector = options.EncodingDetector || null;
    this.SegmentCounter = options.SegmentCounter || null;

    this.registry = options.registry || new PhoneMessageRegistry({
      root: this.root,
      directory: this.config.paths.definitions,
      strict: this.config.strict,
    });
    this.storiesLoader = options.storyLoader || new PhoneStoryLoader({
      root: this.root,
      directory: this.config.paths.stories,
    });
    this.eventBridge = options.eventBridge || new PhoneStudioEventBridge({
      events: options.events || null,
      logger: this.logger,
    });
    this.segmentAnalyzer = options.segmentAnalyzer || new PhoneSegmentAnalyzer({
      encodingDetector: this.EncodingDetector,
      segmentCounter: this.SegmentCounter,
    });
    this.definitionValidator = options.definitionValidator || new PhoneDefinitionValidator();
    this.templateValidator = options.templateValidator || new PhoneTemplateValidator({
      maxBytes: this.config.limits.maxBodyBytes,
      maxSegments: this.config.limits.maxSegments,
    });
    this.policyValidator = options.policyValidator || new PhonePolicyValidator();
    this.renderer = options.renderer || new PhoneViewRenderer({
      app: this.app,
      root: this.root,
      view: options.view || null,
      events: this.eventBridge,
      logger: this.logger,
      viewsPath: this.config.paths.views,
      namespace: this.config.rendering.namespace,
      strict: this.config.strict,
      maxRenderMs: this.config.limits.renderTimeoutMs,
      variables: { maxBytes: this.config.limits.maxVariableBytes },
      segmentAnalyzer: this.segmentAnalyzer,
      text: { maxBytes: this.config.limits.maxBodyBytes },
    });
    this.generator = options.generator || new PhoneMessageGenerator({
      root: this.root,
      generation: options.generation
        || safeResolve(this.app, 'console.generation', null)
        || safeResolve(this.app, 'generation.manager', null),
      messagesPath: this.config.paths.definitions,
      policiesPath: this.config.paths.policies,
      inboundPath: this.config.paths.inbound,
      listenersPath: this.config.paths.listeners,
      viewsPath: this.config.paths.views,
      storiesPath: this.config.paths.stories,
      testsPath: this.config.paths.tests,
    });
    this.manifest = options.manifest || new PhoneManifestManager({
      root: this.root,
      path: this.config.paths.manifest,
      registry: this.registry,
      storyLoader: this.storiesLoader,
    });
    this.snapshots = options.snapshots || new PhoneSnapshotManager({
      root: this.root,
      directory: this.config.paths.snapshots,
    });
    this.messageSnapshots = options.messageSnapshots || new PhoneMessageSnapshotRepository({
      root: this.root,
      directory: this.config.paths.messageSnapshots,
      driver: options.messageSnapshotDriver || this.config.persistence.messageSnapshots.driver,
      collection: options.messageSnapshotCollection || null,
      collectionName: options.messageSnapshotCollectionName || this.config.persistence.messageSnapshots.collection,
      db: options.db || null,
      dbResolver: options.dbResolver || null,
    });
    this.previewManager = options.previewManager || new PhonePreviewManager({
      root: this.root,
      studio: this,
      outputPath: this.config.paths.previews,
    });
    this.guard = options.guard || new PhoneCommandGuard({
      environment: this.config.environment,
      enabled: this.config.cli.sendEnabled,
      liveEnabled: this.config.cli.liveEnabled,
      allowedRecipients: this.config.cli.allowedRecipients,
      allowedPrefixes: this.config.cli.allowedPrefixes,
      allowedProviders: this.config.cli.allowedProviders,
      requireIdempotency: this.config.cli.requireIdempotency,
      requireReason: this.config.cli.requireReason,
      recipientHashSecret: this.config.recipientHashSecret,
    });

    this.queueOps = options.queueOps || new PhoneQueueOperations(null, {});
    this.outboxOps = options.outboxOps || new PhoneOutboxOperations();
    this.suppressionOps = options.suppressionOps || new PhoneSuppressionOperations();
    this.inboundOps = options.inboundOps || new PhoneInboundOperations();
    this.verificationOps = options.verificationOps || new PhoneVerificationOperations();
    this.timeline = options.timeline || new PhoneMessageTimeline();
    this.deliveryInspector = options.deliveryInspector || new PhoneDeliveryInspector();
    this.scenarios = options.scenarios || new PhoneScenarioRunner({ studio: this });

    // Stable application/Console façades. These objects keep the command layer
    // decoupled from provider-specific method names while preserving lazy Phone
    // manager initialization and redaction at every operational boundary.
    this.inbound = Object.freeze({
      list: (opts = {}) => this.inboundOps.list(opts),
      show: (id) => this.inboundOps.show(id),
      replay: (id, opts = {}) => this.inboundOps.replay(id, opts),
      keywords: () => this.inboundOps.keywords(),
      testKeyword: (keyword, payload = {}) => this.inboundOps.test(keyword, payload),
    });
    this.suppressions = Object.freeze({
      list: (opts = {}) => this.suppressionOps.list(opts),
      add: (recipient, reason = 'manual', opts = {}) => this.suppressionOps.add(recipient, {
        ...(typeof reason === 'object' ? reason : opts),
        reason: typeof reason === 'string' ? reason : reason?.reason || 'manual',
      }),
      remove: (recipient, opts = {}) => this.suppressionOps.remove(recipient, opts),
      check: (recipient, opts = {}) => this.suppressionOps.check(recipient, opts),
    });
    this.verification = Object.freeze({
      status: (id) => this.verificationOps.status(id),
      expire: (id, opts = {}) => this.verificationOps.expire(id, opts),
    });

    this.server = null;
    this.initialized = false;
    this._initializing = null;
    this.createdAt = Date.now();
    this.metricsState = {
      renders: 0,
      validations: 0,
      previews: 0,
      simulated: 0,
      deliveries: 0,
      queued: 0,
      failures: 0,
      renderMs: 0,
      segments: 0,
    };
  }

  async initialize(options = {}) {
    if (this.initialized && options.refresh !== true) return this;
    if (this._initializing) return await this._initializing;
    this._initializing = (async () => {
      if (!this.config.enabled) return this;
      this.renderer.setView(this.renderer.view || this.viewResolver());
      this.eventBridge.setEvents(this.eventBridge.events || this.eventsResolver());
      await this.messageSnapshots.init();
      if (this.config.discovery.discoverOnBoot || options.discover === true || options.refresh === true) {
        await this.registry.discover({ refresh: options.refresh === true });
      }
      this.initialized = true;
      return this;
    })().finally(() => { this._initializing = null; });
    return await this._initializing;
  }

  async ready(options = {}) {
    await this.initialize(options);
    if (options.phone === true) this.requirePhoneManager();
    return this;
  }

  setPhoneManager(manager) {
    this.phoneManager = manager || null;
    this._wireManager(this.phoneManager);
    return this;
  }

  requirePhoneManager() {
    if (!this.phoneManager) {
      this.phoneRuntime ||= this.runtimeResolver?.() || null;
      if (this.phoneRuntime?.manager) this.phoneManager = this.phoneRuntime.manager();
      else this.phoneManager = this.managerResolver?.() || null;
      this._wireManager(this.phoneManager);
    }
    if (!this.phoneManager) {
      throw new PhoneLiveDeliveryDeniedError('RawNode Phone manager is unavailable.', {
        code: 'PHONE_MANAGER_UNAVAILABLE',
      });
    }
    return this.phoneManager;
  }

  _wireManager(manager) {
    if (!manager) return;
    this.queueOps.setQueue(manager.queue || null);
    this.queueOps.setRuntime(this.phoneRuntime || null);
    this.outboxOps.setOutbox(manager.outbox || null);
    this.suppressionOps.manager = manager.policy?.suppression || manager.suppression || null;
    this.inboundOps.inbound = manager.inbound || null;
    this.inboundOps.router = manager.inbound?.router || manager.keywordRouter || null;
    this.verificationOps.manager = manager.verification || null;
    this.timeline.receipts = manager.receipts || null;
    this.timeline.inbound = manager.inbound || null;
    this.timeline.audit = manager.audit || null;
    this.timeline.queue = manager.queue || null;
    this.deliveryInspector.receipts = manager.receipts || null;
    this.deliveryInspector.messages = manager.store || manager.receipts || null;
  }

  async discover(options = {}) {
    await this.initialize(options);
    return await this.registry.discover(options);
  }

  async list(options = {}) {
    await this.discover(options);
    return this.registry.list();
  }

  async stories(definition = null) {
    await this.initialize();
    return await this.storiesLoader.list(definition);
  }

  async resolve(input, options = {}) {
    await this.initialize();
    if (typeof input === 'string') {
      await this.registry.discover({ refresh: options.refresh === true });
      const story = options.story
        ? await this.storiesLoader.load(input, options.story, options)
        : null;
      const data = deepMerge({}, story?.data || {}, options.data || {});
      const context = deepMerge({}, story?.context || {}, options.context || {}, {
        locale: options.locale ?? story?.context?.locale,
        theme: options.theme ?? story?.context?.theme,
        tenant: options.tenant ?? story?.context?.tenant,
        tenantId: options.tenantId ?? story?.context?.tenantId,
        correlationId: options.correlationId || null,
      });
      return await this.registry.instantiate(input, data, context);
    }
    if (typeof input === 'function') return new input(options.data || {}, options.context || options);
    if (input instanceof PhoneMessageDefinition || input?.__rawnodePhoneMessageDefinition === true) return input;
    throw new PhoneDefinitionNotFoundError(String(input || ''));
  }

  async variables(name, options = {}) {
    const definition = await this.resolve(name, options);
    const contract = await definition.variables(options);
    return {
      ok: true,
      definition: definition.name?.() || definition.constructor.name,
      contract: contract?.toJSON?.() || clone(contract),
    };
  }

  async validate(input, options = {}) {
    this.metricsState.validations += 1;
    try {
      const definition = await this.resolve(input, options);
      const definitionReport = await this.definitionValidator.validate(definition, { throw: false });
      if (!definitionReport.ok) return { ok: false, definition: definition.name?.(), definitionReport };
      const rendered = await this.renderer.render(definition, {
        ...options,
        definitionValidator: this.definitionValidator,
        throw: false,
        throwVariables: false,
        throwPolicy: false,
      });
      const lint = await this.lintResult(rendered, { ...options, throw: false });
      return {
        ok: lint.ok,
        definition: rendered.definition,
        definitionReport,
        rendering: rendered.toJSON({ includeBody: false }),
        lint: lint.toJSON(),
      };
    } catch (error) {
      if (options.throw === true) throw error;
      return { ok: false, error: safeError(error) };
    }
  }

  async validateNamed(name, options = {}) {
    return await this.validate(name, { story: options.story ?? 'default', ...options });
  }

  async render(input, options = {}) {
    const definition = await this.resolve(input, options);
    const result = await this.renderer.render(definition, {
      ...options,
      definitionValidator: this.definitionValidator,
    });
    this.metricsState.renders += 1;
    this.metricsState.renderMs += result.durationMs;
    this.metricsState.segments += Number(result.analysis?.segments || 0);
    return result;
  }

  async renderNamed(name, options = {}) {
    return await this.render(name, { story: options.story ?? 'default', ...options });
  }

  async lintResult(rendered, options = {}) {
    const template = this.templateValidator.validate(rendered, {
      ...options,
      throw: false,
      maxSegments: options.maxSegments || rendered.policy?.maxSegments || this.config.limits.maxSegments,
    });
    const policy = options.evaluatePolicy === false
      ? { ok: true, decisions: [], denied: [] }
      : (rendered.policyResult && options.recheckPolicy !== true
          ? rendered.policyResult
          : await this.policyValidator.evaluate(rendered, {
              phoneManager: options.phoneManager || this.phoneManager,
              consent: options.consent,
              tenant: rendered.tenant,
            }));
    const errors = [
      ...(template.errors || []),
      ...(policy.denied || []).map((item) => ({
        code: 'PHONE_POLICY_DENIED',
        message: item.reason || item.name || 'Phone policy denied the message.',
        details: item,
      })),
    ];
    const warnings = [...(template.warnings || [])];
    if ((rendered.analysis?.segments || 0) >= this.config.limits.warnSegments) {
      warnings.push({
        code: 'PHONE_SEGMENT_WARNING',
        message: `Message uses ${rendered.analysis.segments} segments.`,
      });
    }
    return new PhoneLintReport({
      definition: rendered.definition,
      story: options.story || null,
      errors,
      warnings,
      strict: options.strict === true,
      checks: [
        { name: 'template', ok: template.ok },
        { name: 'policy', ok: policy.ok },
      ],
      metrics: {
        bytes: Buffer.byteLength(rendered.text),
        characters: rendered.analysis?.characters || Array.from(rendered.text).length,
        encoding: rendered.analysis?.encoding,
        segments: rendered.analysis?.segments,
      },
    });
  }

  async lintNamed(name, options = {}) {
    const rendered = options.rendered || await this.renderNamed(name, options);
    return await this.lintResult(rendered, options);
  }

  async previewNamed(name, options = {}) {
    const result = await this.previewManager.create(name, options);
    this.metricsState.previews += 1;
    await this.eventBridge.emit('phone:previewed', {
      definition: name,
      story: options.story || 'default',
      directory: result.directory,
    });
    return result;
  }

  async buildManifest(options = {}) { return await this.manifest.build(options); }
  async verifyManifest(options = {}) { return await this.manifest.verify(options); }

  async optimize(options = {}) {
    const manifest = await this.buildManifest({ refresh: options.refresh, write: true });
    const validations = [];
    if (options.validate !== false) {
      for (const entry of await this.list()) {
        validations.push(await this.validateNamed(entry.name, { throw: false }));
      }
    }
    return { ok: validations.every((entry) => entry.ok), manifest, validations };
  }

  async testSnapshots(options = {}) {
    const definitions = options.definitions?.length
      ? options.definitions
      : (await this.list()).map((entry) => entry.name);
    const results = [];
    for (const definition of definitions) {
      const stories = options.stories?.length
        ? options.stories
        : (await this.stories(definition)).map((entry) => entry.story);
      for (const story of stories.length ? stories : ['default']) {
        try {
          const rendered = await this.renderNamed(definition, { story });
          results.push({
            definition,
            story,
            ...await this.snapshots.compare(definition, story, rendered, {
              update: options.update === true,
              create: options.update === true,
            }),
          });
        } catch (error) {
          results.push({ definition, story, ok: false, error: safeError(error) });
        }
      }
    }
    return { ok: results.every((entry) => entry.ok), results };
  }

  async runScenario(name, story = 'default', options = {}) {
    return await this.scenarios.run(name, story, options);
  }

  projectProviderPayload(rendered, options = {}) {
    return rendered.providerPayload({
      includeRecipients: options.includeRecipients === true,
      includeBody: options.includeBody === true,
      includeIdempotency: options.includeIdempotency === true,
      recipientHashSecret: this.config.recipientHashSecret,
    });
  }

  async persistSnapshot(rendered, options = {}) {
    const envelope = rendered.envelope?.toJSON?.() || rendered.envelope || {};
    const snapshot = new PhoneMessageSnapshot({
      definition: rendered.definition,
      definitionVersion: options.definitionVersion || 1,
      templateChecksum: rendered.hash,
      body: rendered.text,
      encoding: rendered.analysis?.encoding,
      segments: rendered.analysis?.segments,
      category: rendered.category,
      channel: rendered.channel,
      tenantId: rendered.tenant,
      locale: rendered.locale,
      provider: options.provider || envelope.provider,
      recipients: array(options.to || envelope.to),
      recipientHashSecret: this.config.recipientHashSecret,
      idempotencyKey: options.idempotencyKey || rendered.idempotencyKey,
      expiresAt: options.expiresAt || rendered.expiresAt,
      policy: rendered.policy?.toJSON?.() || rendered.policy,
      metadata: rendered.metadata,
    });
    return await this.messageSnapshots.put(snapshot.toJSON({ includeBody: true }));
  }

  async testNamed(name, options = {}) {
    const rendered = await this.renderNamed(name, options);
    if (options.live === true) return await this.deliverRendered(rendered, { ...options, test: true, live: true });
    const snapshot = await this.persistSnapshot(rendered, options);
    this.metricsState.simulated += 1;
    const result = {
      ok: true,
      simulated: true,
      provider: options.provider || rendered.envelope?.provider || 'fake',
      messageId: `fake_${sha256(`${rendered.hash}:${Date.now()}`).slice(0, 24)}`,
      status: 'accepted',
      segments: rendered.analysis?.segments || 1,
      snapshotId: snapshot.id,
      recipient: (options.to || rendered.envelope?.to?.[0]) ? '[redacted]' : null,
    };
    await this.eventBridge.emit('phone:accepted', { definition: rendered.definition, ...result });
    return result;
  }

  async deliverNamed(name, options = {}) {
    return await this.deliverRendered(await this.renderNamed(name, options), options);
  }

  async deliverRendered(rendered, options = {}) {
    const envelope = rendered.envelope?.toJSON?.() || rendered.envelope || {};
    const request = {
      to: options.to || envelope.to,
      provider: options.provider || envelope.provider,
      idempotencyKey: options.idempotencyKey || rendered.idempotencyKey,
      reason: options.reason,
      live: options.live === true,
    };
    this.guard.assertLive(request);
    if (rendered.expiresAt && Date.parse(rendered.expiresAt) <= Date.now()) {
      throw new PhonePolicyDeniedError('Phone message has expired.', { code: 'PHONE_MESSAGE_EXPIRED' });
    }
    const manager = this.requirePhoneManager();
    const policy = await this.policyValidator.evaluate(rendered, {
      phoneManager: manager,
      consent: options.consent,
    });
    if (!policy.ok) {
      throw new PhonePolicyDeniedError('Phone delivery policy rejected the message.', { details: policy });
    }
    const snapshot = await this.persistSnapshot(rendered, request);
    const payload = this._providerPayload(rendered, { ...options, ...request, snapshotId: snapshot.id });
    await this.eventBridge.emit('phone:sending', {
      definition: rendered.definition,
      provider: request.provider,
      category: rendered.category,
      channel: rendered.channel,
      snapshotId: snapshot.id,
    });
    try {
      const result = await dispatchManager(manager, payload, options);
      this.metricsState.deliveries += 1;
      await this.eventBridge.emit('phone:sent', {
        definition: rendered.definition,
        messageId: result?.id || result?.messageId || result?.providerMessageId || null,
        provider: result?.provider || request.provider,
        status: result?.status || null,
        segments: rendered.analysis?.segments,
        snapshotId: snapshot.id,
      });
      return redact({ ok: true, snapshotId: snapshot.id, result });
    } catch (error) {
      this.metricsState.failures += 1;
      await this.eventBridge.emit('phone:failed', {
        definition: rendered.definition,
        provider: request.provider,
        error: safeError(error),
        snapshotId: snapshot.id,
      });
      throw error;
    }
  }

  async queueNamed(name, options = {}) {
    const rendered = await this.renderNamed(name, options);
    if (options.cli === true) {
      this.guard.assertLive({
        to: options.to || rendered.envelope?.to,
        provider: options.provider || rendered.envelope?.provider,
        idempotencyKey: options.idempotencyKey || rendered.idempotencyKey,
        reason: options.reason,
        live: options.live === true,
      });
    }
    const manager = this.requirePhoneManager();
    const policy = await this.policyValidator.evaluate(rendered, {
      phoneManager: manager,
      consent: options.consent,
    });
    if (!policy.ok) {
      throw new PhonePolicyDeniedError('Phone queue-admission policy rejected the message.', { details: policy });
    }
    const snapshot = await this.persistSnapshot(rendered, options);
    const payload = this._providerPayload(rendered, { ...options, snapshotId: snapshot.id });
    const queue = manager.queue;
    let result;
    if (typeof manager.queueMessage === 'function') result = await manager.queueMessage(payload, options);
    else if (typeof queue?.enqueue === 'function') result = await queue.enqueue(payload, options);
    else if (typeof queue?.push === 'function') result = await queue.push(payload, options);
    else throw new PhoneStudioConfigurationError('RawNode Phone queue is not enabled.', { code: 'PHONE_QUEUE_UNAVAILABLE' });
    this.metricsState.queued += 1;
    await this.eventBridge.emit('phone:queued', {
      definition: rendered.definition,
      snapshotId: snapshot.id,
      jobId: result?.id || result?.jobId || null,
    });
    return redact({ ok: true, snapshotId: snapshot.id, result });
  }

  async laterNamed(name, options = {}) {
    const delayMs = parseDuration(options.delay ?? options.delayMs, 0);
    return await this.queueNamed(name, {
      ...options,
      scheduleAt: options.scheduleAt || new Date(Date.now() + delayMs).toISOString(),
    });
  }

  async sendBatch(name, recipients, options = {}) {
    const concurrency = Math.max(
      1,
      Math.min(64, Number(options.concurrency) || this.config.limits.batchConcurrency),
    );
    const limit = this.config.limits.batchMaxRecipients;
    const iterator = await toAsyncIterator(recipients, this.root);
    const results = [];
    let accepted = 0;
    let sequence = 0;
    let reading = false;
    let done = false;

    const next = async () => {
      // Async iterators are not required to tolerate concurrent next() calls.
      // Serialize acquisition while delivery itself remains bounded-concurrent.
      while (reading) await new Promise((resolve) => setImmediate(resolve));
      if (done) return { done: true };
      reading = true;
      try {
        const item = await iterator.next();
        done = item.done === true;
        return item;
      } finally {
        reading = false;
      }
    };

    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (true) {
        const entry = await next();
        if (entry.done) return;
        const index = sequence++;
        accepted += 1;
        if (accepted > limit) {
          throw new PhoneStudioConfigurationError('Phone batch recipient limit exceeded.', {
            code: 'PHONE_BATCH_RECIPIENT_LIMIT',
            details: { count: accepted, limit },
          });
        }
        const item = typeof entry.value === 'string'
          ? { to: entry.value }
          : (entry.value || {});
        try {
          const operation = options.queue === true ? 'queueNamed' : 'deliverNamed';
          results[index] = await this[operation](name, {
            ...options,
            ...item,
            data: deepMerge({}, options.data || {}, item.data || {}, {
              to: item.to || item.recipient,
            }),
            to: item.to || item.recipient,
            idempotencyKey: item.idempotencyKey
              || `${options.idempotencyKeyPrefix || kebab(name)}:${index}`,
          });
        } catch (error) {
          results[index] = { ok: false, error: safeError(error) };
          if (options.failFast) throw error;
        }
      }
    }));

    return {
      ok: results.every((entry) => entry?.ok !== false),
      count: results.length,
      results,
    };
  }

  _providerPayload(rendered, options = {}) {
    const envelope = rendered.envelope?.toJSON?.() || rendered.envelope || {};
    const raw = {
      channel: rendered.channel,
      to: array(options.to || envelope.to),
      from: options.from || envelope.from,
      body: rendered.text,
      media: envelope.media || [],
      provider: options.provider || envelope.provider,
      idempotencyKey: options.idempotencyKey || rendered.idempotencyKey,
      scheduleAt: options.scheduleAt || null,
      expiresAt: options.expiresAt || rendered.expiresAt,
      tenantId: rendered.tenant,
      metadata: {
        ...(envelope.metadata || {}),
        ...(rendered.metadata || {}),
        definition: rendered.definition,
        snapshotId: options.snapshotId,
        category: rendered.category,
        locale: rendered.locale,
        segments: rendered.analysis?.segments,
        encoding: rendered.analysis?.encoding,
      },
    };
    if (this.PhoneMessage) {
      try { return new this.PhoneMessage(raw); } catch {}
    }
    return raw;
  }

  async test(name, options = {}) { return await this.testNamed(name, options); }
  async send(name, options = {}) { return await this.deliverNamed(name, options); }
  async queue(name, options = {}) { return await this.queueNamed(name, options); }
  async later(name, options = {}) { return await this.laterNamed(name, options); }
  async messages(options = {}) {
    this.requirePhoneManager();
    return await this.deliveryInspector.messages(options);
  }
  async message(id) {
    this.requirePhoneManager();
    return await this.deliveryInspector.message(id);
  }
  async messageTimeline(id, options = {}) {
    this.requirePhoneManager();
    return await this.timeline.build(id, options);
  }

  async startServer(options = {}) {
    if (!this.server) {
      this.server = new PhoneStudioServer({ studio: this, ...this.config.studio, ...options });
    }
    return await this.server.start();
  }

  async closeServer() {
    if (!this.server) return;
    await this.server.close();
    this.server = null;
  }

  async stopServer() { return await this.closeServer(); }

  async providers() {
    const manager = this.requirePhoneManager();
    return manager.registry?.metadata?.() || manager.providers?.() || [];
  }

  async doctor(options = {}) {
    await this.initialize({ discover: true });
    const health = options.probe
      ? await Promise.resolve(this.requirePhoneManager().health?.check?.({ probe: true }) || this.requirePhoneManager().health?.snapshot?.())
      : null;
    return {
      ok: true,
      environment: this.config.environment,
      enabled: this.config.enabled,
      strict: this.config.strict,
      definitions: this.registry.entries.size,
      view: !!this.renderer.view,
      managerInitialized: !!this.phoneManager,
      liveCliEnabled: this.guard.enabled && this.guard.liveEnabled,
      health: redact(health),
    };
  }

  health() {
    return {
      ok: true,
      enabled: this.config.enabled,
      initialized: this.initialized,
      definitions: this.registry.entries.size,
      discovered: this.registry.discovered,
      view: !!this.renderer.view,
      manager: !!this.phoneManager,
      server: this.server?.snapshot?.() || { listening: false },
    };
  }

  metrics(options = {}) {
    const renders = this.metricsState.renders || 1;
    const metrics = {
      ...this.metricsState,
      averageRenderMs: this.metricsState.renderMs / renders,
      averageSegments: this.metricsState.segments / renders,
      uptimeMs: Date.now() - this.createdAt,
    };
    if (options.prometheus !== true) return metrics;
    const prefix = 'rawnode_phone_studio';
    return Object.entries(metrics)
      .filter(([, value]) => Number.isFinite(Number(value)))
      .map(([key, value]) => `${prefix}_${key.replace(/([A-Z])/g, '_$1').toLowerCase()} ${Number(value)}`)
      .join('\n');
  }

  snapshot() {
    return {
      config: redact(this.config),
      health: this.health(),
      metrics: this.metrics(),
      registry: { discovered: this.registry.discovered, count: this.registry.entries.size },
      events: this.eventBridge.snapshot(),
    };
  }

  async clear() {
    this.registry.clear();
    this.storiesLoader.clear?.();
    this.initialized = false;
    return { ok: true };
  }

  async close() {
    await this.closeServer();
    await this.clear();
  }
}

async function dispatchManager(manager, payload, options) {
  const target = options.provider && typeof manager.using === 'function'
    ? manager.using(options.provider)
    : manager;
  for (const method of ['send', 'deliver', 'dispatch', 'execute']) {
    if (typeof target?.[method] === 'function') return await target[method](payload, options);
  }
  if (typeof manager.phone?.send === 'function') return await manager.phone.send(payload, options);
  throw new PhoneLiveDeliveryDeniedError(
    'RawNode Phone manager does not expose send(), deliver(), dispatch(), or execute().',
    { code: 'PHONE_DELIVERY_METHOD_UNAVAILABLE' },
  );
}

async function* readJsonLines(file) {
  const stream = createReadStream(file, { encoding: 'utf8' });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  let lineNumber = 0;
  try {
    for await (const line of lines) {
      lineNumber += 1;
      const text = line.trim();
      if (!text || text.startsWith('#')) continue;
      try {
        yield JSON.parse(text);
      } catch (cause) {
        throw new PhoneStudioConfigurationError(
          `Invalid JSONL recipient record at line ${lineNumber}.`,
          {
            code: 'PHONE_BATCH_JSONL_INVALID',
            cause,
            details: { file, line: lineNumber },
          },
        );
      }
    }
  } finally {
    lines.close();
    stream.destroy();
  }
}


async function toAsyncIterator(source, root) {
  if (source && typeof source[Symbol.asyncIterator] === 'function') {
    return source[Symbol.asyncIterator]();
  }
  if (source && typeof source[Symbol.iterator] === 'function' && typeof source !== 'string') {
    const iterator = source[Symbol.iterator]();
    return { next: async () => iterator.next() };
  }
  const file = ensureInside(root, path.resolve(root, String(source)), 'phone batch recipient file');
  await assertNoSymlinkEscape(root, file);
  return readJsonLines(file)[Symbol.asyncIterator]();
}

function normalizeConfig(input = {}) {
  const legacy = {
    paths: {
      definitions: input.definitionsPath,
      views: input.viewsPath,
      stories: input.storiesPath,
      previews: input.previewPath,
      manifest: input.manifestPath,
      snapshots: input.snapshotPath,
    },
    limits: {
      maxVariableBytes: input.maxVariableBytes,
      maxBodyBytes: input.maxBodyBytes,
      maxSegments: input.maxSegments,
      warnSegments: input.warnSegments,
    },
  };
  const environment = String(
    input.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development',
  ).toLowerCase();
  const env = phoneStudioEnvironment(process.env, environment);
  const config = deepMerge({}, DEFAULTS, env, legacy, input);
  config.environment = environment;
  config.enabled = parseBool(config.enabled, true);
  config.strict = parseBool(config.strict, environment === 'production');
  config.discovery = deepMerge({}, DEFAULTS.discovery, config.discovery || {});
  config.paths = deepMerge({}, DEFAULTS.paths, config.paths || {});
  config.limits = deepMerge({}, DEFAULTS.limits, config.limits || {});
  config.rendering = deepMerge({}, DEFAULTS.rendering, config.rendering || {});
  config.persistence = deepMerge({}, DEFAULTS.persistence, config.persistence || {});
  config.cli = deepMerge({}, DEFAULTS.cli, config.cli || {});
  config.studio = deepMerge({}, DEFAULTS.studio, config.studio || {});
  return config;
}

function phoneStudioEnvironment(env = process.env, environment = 'development') {
  const bool = (name) => env[name] == null || env[name] === '' ? undefined : parseBool(env[name], undefined);
  const text = (name) => env[name] == null || String(env[name]).trim() === '' ? undefined : String(env[name]).trim();
  const number = (name, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) => {
    const value = Number(env[name]);
    return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : undefined;
  };
  const list = (name) => {
    const value = text(name);
    return value === undefined ? undefined : value.split(',').map((item) => item.trim()).filter(Boolean);
  };
  return {
    enabled: bool('PHONE_STUDIO_ENABLED'),
    strict: bool('PHONE_STUDIO_STRICT') ?? (environment === 'production' ? true : undefined),
    discovery: { discoverOnBoot: bool('PHONE_STUDIO_DISCOVER_ON_BOOT') },
    paths: {
      definitions: text('PHONE_DEFINITIONS_PATH'),
      policies: text('PHONE_POLICIES_PATH'),
      inbound: text('PHONE_INBOUND_PATH'),
      listeners: text('PHONE_LISTENERS_PATH'),
      views: text('PHONE_VIEWS_PATH'),
      stories: text('PHONE_STORIES_PATH'),
      previews: text('PHONE_PREVIEW_PATH'),
      manifest: text('PHONE_MANIFEST_PATH'),
      snapshots: text('PHONE_SNAPSHOT_PATH'),
      messageSnapshots: text('PHONE_MESSAGE_SNAPSHOT_PATH'),
      tests: text('PHONE_TESTS_PATH'),
    },
    limits: {
      maxVariableBytes: number('PHONE_TEMPLATE_MAX_VARIABLE_BYTES', 1_024),
      maxBodyBytes: number('PHONE_TEMPLATE_MAX_BODY_BYTES', 1_024),
      maxSegments: number('PHONE_TEMPLATE_MAX_SEGMENTS', 1, 100),
      warnSegments: number('PHONE_TEMPLATE_WARN_SEGMENTS', 1, 100),
      renderTimeoutMs: number('PHONE_TEMPLATE_RENDER_TIMEOUT_MS', 1),
      batchConcurrency: number('PHONE_BATCH_CONCURRENCY', 1, 64),
      batchMaxRecipients: number('PHONE_BATCH_MAX_RECIPIENTS', 1, 1_000_000),
    },
    rendering: { namespace: text('PHONE_VIEW_NAMESPACE') },
    persistence: {
      messageSnapshots: {
        driver: text('PHONE_MESSAGE_SNAPSHOT_DRIVER'),
        collection: text('PHONE_MESSAGE_SNAPSHOT_COLLECTION'),
      },
    },
    recipientHashSecret: text('PHONE_RECIPIENT_HASH_SECRET'),
    cli: {
      sendEnabled: bool('PHONE_CLI_SEND_ENABLED'),
      liveEnabled: bool('PHONE_CLI_LIVE_ENABLED'),
      allowedRecipients: list('PHONE_CLI_ALLOWED_RECIPIENTS'),
      allowedPrefixes: list('PHONE_CLI_ALLOWED_PREFIXES'),
      allowedProviders: list('PHONE_CLI_ALLOWED_PROVIDERS'),
      requireIdempotency: bool('PHONE_CLI_REQUIRE_IDEMPOTENCY'),
      requireReason: bool('PHONE_CLI_REQUIRE_REASON'),
    },
    studio: {
      host: text('PHONE_STUDIO_HOST'),
      port: number('PHONE_STUDIO_PORT', 0, 65_535),
      requireToken: bool('PHONE_STUDIO_REQUIRE_TOKEN'),
    },
  };
}

export function createPhoneStudio(options = {}) {
  return new PhoneStudioManager(options);
}

export default PhoneStudioManager;
