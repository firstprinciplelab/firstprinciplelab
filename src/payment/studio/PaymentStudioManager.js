'use strict';

import path from 'node:path';
import { createWriteStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';

import PaymentDefinition from './contracts/PaymentDefinition.js';
import PaymentEnvelope from './contracts/PaymentEnvelope.js';
import PaymentOperationPolicy from './contracts/PaymentOperationPolicy.js';
import ReceiptDefinition from './contracts/ReceiptDefinition.js';
import PaymentDefinitionRegistry from './registry/PaymentDefinitionRegistry.js';
import PaymentStoryLoader from './registry/PaymentStoryLoader.js';
import PaymentManifestManager from './registry/PaymentManifestManager.js';
import PaymentDefinitionValidator from './validation/PaymentDefinitionValidator.js';
import PaymentOperationValidator from './validation/PaymentOperationValidator.js';
import PaymentViewValidator from './validation/PaymentViewValidator.js';
import PaymentLintReport from './validation/PaymentLintReport.js';
import PaymentViewRenderer from './rendering/PaymentViewRenderer.js';
import ReceiptIntegrity from './receipts/ReceiptIntegrity.js';
import ReceiptNumberGenerator from './receipts/ReceiptNumberGenerator.js';
import ReceiptProjector from './receipts/ReceiptProjector.js';
import ReceiptRepository from './receipts/ReceiptRepository.js';
import ReceiptDeliveryService from './receipts/ReceiptDeliveryService.js';
import PaymentApprovalService from './operations/PaymentApprovalService.js';
import PaymentCommandGuard from './operations/PaymentCommandGuard.js';
import PaymentExecutionAdapter from './operations/PaymentExecutionAdapter.js';
import PaymentTimelineService from './operations/PaymentTimelineService.js';
import PaymentQueueOperations from './operations/PaymentQueueOperations.js';
import ReconciliationPlanner from './operations/ReconciliationPlanner.js';
import SettlementInspector from './operations/SettlementInspector.js';
import DisputeInspector from './operations/DisputeInspector.js';
import PaymentPreviewManager from './preview/PaymentPreviewManager.js';
import PaymentStudioServer from './preview/PaymentStudioServer.js';
import PaymentGenerator from './generation/PaymentGenerator.js';
import PaymentStudioEventBridge from './events/PaymentStudioEventBridge.js';
import PaymentScenarioRunner from './testing/PaymentScenarioRunner.js';
import PaymentSnapshotManager from './testing/PaymentSnapshotManager.js';
import {
  PaymentDefinitionNotFoundError,
  PaymentOperationDeniedError,
  PaymentStudioConfigurationError,
} from './errors/PaymentStudioError.js';
import {
  clone,
  csv,
  deepMerge,
  importFile,
  integer,
  kebab,
  parseBool,
  redact,
  safeError,
  safeResolve,
  walk,
} from './support/index.js';

export class PaymentStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = resolveRoot(options.root, this.app);
    this.paymentManager = options.paymentManager || null;
    this.view = options.view || null;
    this.events = options.events || null;
    this.mailStudio = options.mailStudio || null;
    this.mail = options.mail || null;
    this.db = options.db || null;
    this.logger = options.logger || safeResolve(this.app, 'logger', console) || console;
    this.config = normalizeConfig(options.config || {});

    this.registry = options.registry || new PaymentDefinitionRegistry({
      root: this.root,
      directory: this.config.paths.definitions,
      strict: this.config.strict,
    });
    this.storiesLoader = options.storyLoader || new PaymentStoryLoader({
      root: this.root,
      directory: this.config.paths.stories,
    });
    this.eventsBridge = options.eventBridge || new PaymentStudioEventBridge({
      events: this.events,
      logger: this.logger,
    });
    this.definitionValidator = options.definitionValidator || new PaymentDefinitionValidator({
      maxBytes: this.config.limits.maxVariableBytes,
      maxMetadataKeys: this.config.limits.maxMetadataKeys,
      maxMetadataValueBytes: this.config.limits.maxMetadataValueBytes,
    });
    this.operationValidator = options.operationValidator || new PaymentOperationValidator({
      maximumAmount: this.config.limits.maximumAmountMinor,
    });
    this.viewValidator = options.viewValidator || new PaymentViewValidator({
      maxHtmlBytes: this.config.limits.maxHtmlBytes,
      maxTextBytes: this.config.limits.maxTextBytes,
    });
    this.renderer = options.renderer || new PaymentViewRenderer({
      app: this.app,
      root: this.root,
      view: this.view,
      viewsPath: this.config.paths.views,
      namespace: this.config.rendering.namespace,
      strict: this.config.strict,
      maxRenderMs: this.config.limits.renderTimeoutMs,
      variableOptions: { maxBytes: this.config.limits.maxVariableBytes },
    });

    this.integrity = options.integrity || new ReceiptIntegrity({
      algorithm: this.config.receipts.integrity.algorithm,
      key: this.config.receipts.integrity.key,
      keyId: this.config.receipts.integrity.keyId,
    });
    this.numbers = options.numbers || new ReceiptNumberGenerator({
      prefix: this.config.receipts.numberPrefix,
      sequence: options.receiptSequence,
    });
    this.projector = options.projector || new ReceiptProjector({
      integrity: this.integrity,
      numbers: this.numbers,
      merchant: this.config.receipts.merchant,
    });
    this.receipts = options.receipts || new ReceiptRepository({
      root: this.root,
      driver: this.config.receipts.driver,
      directory: this.config.paths.receipts,
      collectionName: this.config.receipts.collection,
      collection: options.receiptCollection,
      db: this.db,
    });
    this.delivery = options.delivery || new ReceiptDeliveryService({
      app: this.app,
      mailStudio: this.mailStudio,
      mail: this.mail,
      events: this.events,
    });
    this.approvals = options.approvals || new PaymentApprovalService({
      root: this.root,
      driver: this.config.approvals.driver,
      directory: this.config.paths.approvals,
      collectionName: this.config.approvals.collection,
      collection: options.approvalCollection,
      db: this.db,
      ttlMs: this.config.approvals.ttlMs,
    });
    this.guard = options.guard || new PaymentCommandGuard({
      app: this.app,
      environment: this.config.environment,
      mutationsEnabled: this.config.cli.mutationsEnabled,
      liveEnabled: this.config.cli.liveEnabled,
      allowedOperations: this.config.cli.allowedOperations,
      allowedProviders: this.config.cli.allowedProviders,
      allowedEnvironments: this.config.cli.allowedEnvironments,
      requireReason: this.config.cli.requireReason,
      requireIdempotency: this.config.cli.requireIdempotency,
      requireApproval: this.config.cli.requireApproval,
      requireDistributedLock: this.config.cli.requireDistributedLock,
      requireAudit: this.config.cli.requireAudit,
      maximumAmount: this.config.cli.maximumAmountMinor,
      lockTtlMs: this.config.cli.lockTtlMs,
      approvals: this.approvals,
    });
    this.execution = options.execution || new PaymentExecutionAdapter({ manager: this.paymentManager });
    this.timeline = options.timeline || new PaymentTimelineService({
      manager: this.paymentManager,
      receipts: this.receipts,
      limit: this.config.limits.timelineItems,
    });
    this.queueOps = options.queueOps || new PaymentQueueOperations({
      manager: this.paymentManager,
      logger: this.logger,
    });
    this.reconciliation = options.reconciliation || new ReconciliationPlanner({
      service: this.paymentManager?.reconciliation,
      events: this.events,
    });
    this.settlements = options.settlements || new SettlementInspector({ manager: this.paymentManager });
    this.disputes = options.disputes || new DisputeInspector({ manager: this.paymentManager });
    this.generator = options.generator || new PaymentGenerator({
      root: this.root,
      generation: options.generation
        || safeResolve(this.app, 'console.generation')
        || safeResolve(this.app, 'generation.manager'),
      paymentsPath: this.config.paths.definitions,
      receiptsPath: this.config.paths.receiptDefinitions,
      policiesPath: this.config.paths.policies,
      listenersPath: this.config.paths.listeners,
      viewsPath: this.config.paths.views,
      storiesPath: this.config.paths.stories,
      testsPath: this.config.paths.tests,
    });
    this.manifest = options.manifest || new PaymentManifestManager({
      root: this.root,
      path: this.config.paths.manifest,
      registry: this.registry,
      storyLoader: this.storiesLoader,
    });
    this.previewManager = options.previewManager || new PaymentPreviewManager({
      root: this.root,
      studio: this,
      outputPath: this.config.paths.previews,
    });
    this.scenarios = options.scenarios || new PaymentScenarioRunner({
      studio: this,
      manager: this.paymentManager,
    });
    this.snapshots = options.snapshots || new PaymentSnapshotManager({
      root: this.root,
      directory: this.config.paths.snapshots,
      studio: this,
    });

    this.server = null;
    this.initialized = false;
    this._initializing = null;
    this._closed = false;
  }

  setPaymentManager(manager) {
    this.paymentManager = manager || null;
    this.execution.setManager(manager);
    this.timeline.setManager(manager);
    this.queueOps.setManager(manager);
    this.reconciliation.setService(manager?.reconciliation || null);
    this.settlements.manager = manager;
    this.disputes.manager = manager;
    this.scenarios.manager = manager;
    return this;
  }

  async initialize(options = {}) {
    if (this.initialized && options.refresh !== true) return this;
    if (this._initializing) return await this._initializing;

    this._initializing = (async () => {
      if (!this.config.enabled) return this;
      this.view ||= safeResolve(this.app, 'view');
      this.events ||= safeResolve(this.app, 'events');
      this.mailStudio ||= safeResolve(this.app, 'mail.studio');
      this.mail ||= safeResolve(this.app, 'mail.manager') || safeResolve(this.app, 'mail');
      this.db ||= safeResolve(this.app, 'db');

      this.renderer.setView(this.view);
      this.eventsBridge.setEvents(this.events);
      this.delivery.mailStudio = this.mailStudio;
      this.delivery.mail = this.mail;
      this.delivery.events = this.events;
      if (!this.receipts.db && this.db) this.receipts.db = this.db;
      if (!this.approvals.collection && this.db?.collection) {
        this.approvals.collection = this.db.collection(this.config.approvals.collection);
      }
      await this.receipts.init();
      if (this.config.discovery.discoverOnBoot !== false || options.discover === true) {
        await this.registry.discover({ refresh: options.refresh === true });
      }
      this.initialized = true;
      this._closed = false;
      return this;
    })().finally(() => {
      this._initializing = null;
    });

    return await this._initializing;
  }

  async ready(options = {}) {
    await this.initialize(options);
    if (options.payment === true) {
      const manager = this.paymentManager || safeResolve(this.app, 'payment.manager');
      if (manager) this.setPaymentManager(manager);
    }
    return this;
  }

  async list(options = {}) {
    await this.initialize({ refresh: options.refresh });
    return this.registry.list();
  }

  async stories(definition = null) {
    await this.initialize();
    return await this.storiesLoader.list(definition);
  }

  async loadStory(definition, story = 'successful', options = {}) {
    await this.initialize();
    return await this.storiesLoader.load(definition, story, options);
  }

  async resolve(input, options = {}) {
    await this.initialize();
    if (typeof input === 'string') {
      const story = options.story
        ? await this.loadStory(input, options.story, options).catch((error) => {
            if (options.storyRequired === true) throw error;
            return null;
          })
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
    if (input instanceof PaymentDefinition || input?.__rawnodePaymentDefinition === true) return input;
    throw new PaymentDefinitionNotFoundError(String(input || ''));
  }

  async validate(input, options = {}) {
    const definition = await this.resolve(input, options);
    const validation = await this.definitionValidator.validate(definition, options.context || {}, options);
    if (validation.ok && validation.envelope) {
      const policyInput = (validation.resolvedRaw || validation.resolved)?.operationPolicy;
      if (policyInput) {
        const policy = PaymentOperationPolicy.create(policyInput);
        const policyErrors = [];
        if (!policy.allowsOperation(validation.envelope.operation)) policyErrors.push('operation_not_allowed');
        if (!policy.allowsProvider(validation.envelope.provider)) policyErrors.push('provider_not_allowed');
        if (!policy.allowsCurrency(validation.envelope.currency)) policyErrors.push('currency_not_allowed');
        if (validation.envelope.amount < policy.minimumAmount) policyErrors.push('amount_below_minimum');
        if (validation.envelope.amount > policy.maximumAmount) policyErrors.push('amount_above_maximum');
        if (policy.requiresIdempotency && !validation.envelope.idempotencyKey) policyErrors.push('idempotency_required');
        if (options.execution === true && this.config.environment === 'production' && !policy.allowProduction) policyErrors.push('production_not_allowed');
        if (options.execution === true && policy.requiresReason && !options.reason) policyErrors.push('reason_required');
        if (options.execution === true && policy.requiresApproval && !options.approvalId) policyErrors.push('approval_required');
        if (policyErrors.length) {
          const errors = [
            ...(validation.errors || []),
            ...policyErrors.map((code) => ({ code: `PAYMENT_POLICY_${code.toUpperCase()}`, path: 'operationPolicy', message: code })),
          ];
          return { ...validation, ok: false, errors, policy: policy.toJSON() };
        }
        return { ...validation, policy: policy.toJSON() };
      }
    }
    return validation;
  }

  async validateNamed(name, options = {}) {
    return await this.validate(name, { story: options.story ?? 'successful', ...options });
  }

  async variables(name, options = {}) {
    const definition = await this.resolve(name, { story: options.story || 'successful', ...options });
    const contract = await definition.variables();
    return {
      ok: true,
      definition: definition.name(),
      contract: contract?.toJSON?.() || contract,
    };
  }

  async envelope(input, options = {}) {
    const validation = await this.validate(input, options);
    if (!validation.ok || !validation.envelope) {
      throw new PaymentStudioConfigurationError('Unable to create a payment envelope.', {
        code: 'PAYMENT_ENVELOPE_CREATION_FAILED',
        details: validation,
      });
    }
    return validation.envelope;
  }

  async execute(input, options = {}) {
    await this.ready({ payment: true });
    const envelope = input instanceof PaymentEnvelope ? input : await this.envelope(input, { ...options, execution: true });
    if (envelope.expiresAt && Date.parse(envelope.expiresAt) <= Date.now()) {
      throw new PaymentOperationDeniedError('Payment definition has expired.', {
        code: 'PAYMENT_DEFINITION_EXPIRED',
      });
    }
    const manager = this.requirePaymentManager();
    const executionInput = envelope.toExecutionInput();
    const executionOptions = envelope.toExecutionOptions(options);
    const plan = this.guard.plan(
      envelope.operation,
      { ...executionInput, transactionId: options.transactionId },
      {
        ...executionOptions,
        live: options.live,
        reason: options.reason,
        actor: options.actor,
      },
    );

    if (options.live !== true) {
      return { ok: true, planned: true, plan, envelope: envelope.toJSON() };
    }

    const result = await this.guard.execute(
      plan,
      () => this.execution.execute(envelope.operation, executionInput, {
        ...executionOptions,
        manager,
        signal: options.signal,
      }),
      { ...options, live: true },
    );
    await this.eventsBridge.emit('operation:executed', {
      transactionId: result?.id || result?.transactionId || null,
      operationId: result?.operationId || null,
      provider: result?.provider || envelope.provider,
      tenantId: envelope.tenantId,
      data: { operation: envelope.operation, status: result?.status || null },
    });
    return result;
  }

  async executeOperation(operation, input = {}, options = {}) {
    await this.ready({ payment: true });
    this.operationValidator.validate(operation, input);
    const manager = this.requirePaymentManager();
    const plan = this.guard.plan(operation, input, options);
    if (options.live !== true) return { ok: true, planned: true, plan };
    return await this.guard.execute(
      plan,
      () => this.execution.execute(String(operation).toLowerCase(), clone(input, { circular: 'throw' }), {
        manager,
        provider: options.provider,
        tenantId: options.tenantId,
        idempotencyKey: options.idempotencyKey,
        signal: options.signal,
        context: options.context,
      }),
      { ...options, live: true },
    );
  }

  async renderNamed(name, options = {}) {
    const definition = await this.resolve(name, { story: options.story || 'successful', ...options });
    const validation = await this.definitionValidator.validate(definition, options.context || {}, {
      ...options,
      throw: true,
    });
    const story = options.story
      ? await this.loadStory(name, options.story, options).catch(() => null)
      : null;
    const syntheticResult = synthesizeResult(validation.envelope, story, options.result);
    const snapshot = options.receipt
      ? await this.receipts.require(options.receipt)
      : await this.projector.project(syntheticResult, {
          tenantId: validation.envelope.tenantId,
          provider: validation.envelope.provider,
          customer: validation.envelope.customer,
          lineItems: story?.data?.lineItems || options.lineItems,
          metadata: {
            definition: validation.envelope.definition,
            story: options.story || null,
          },
          locale: options.locale || story?.context?.locale || 'en',
          createdAt: options.createdAt || '2026-01-01T00:00:00.000Z',
          paidAt: syntheticResult.paidAt,
        });
    const receiptDefinition = await this.resolveReceiptDefinition(await definition.receipt(), snapshot, options);
    return await this.renderer.render(snapshot, receiptDefinition, {
      ...options,
      story: options.story || null,
      data: deepMerge({}, (validation.resolvedRaw || validation.resolved)?.payload || {}, options.data || {}),
    });
  }

  async lintNamed(name, options = {}) {
    const validation = await this.validateNamed(name, { ...options, throw: false });
    const errors = [...(validation.errors || [])];
    const warnings = [...(validation.warnings || [])];
    const checks = { definition: validation.ok };

    if (validation.ok) {
      try {
        const rendered = await this.renderNamed(name, options);
        const view = this.viewValidator.validate(rendered, { requireText: true });
        errors.push(...view.errors);
        warnings.push(...view.warnings);
        checks.view = view.ok;
        const integrity = await this.verifyReceipt(rendered.receipt, { throw: false });
        checks.integrity = integrity.ok;
        if (!integrity.ok) {
          errors.push({
            code: 'PAYMENT_RECEIPT_INTEGRITY_FAILED',
            message: integrity.reason || 'Receipt integrity failed.',
          });
        }
      } catch (error) {
        errors.push({ code: error.code || 'PAYMENT_RENDER_FAILED', message: error.message });
        checks.view = false;
      }
    }

    return new PaymentLintReport({
      definition: name,
      story: options.story || 'successful',
      errors,
      warnings,
      checks,
    }).toJSON();
  }

  async previewNamed(name, options = {}) {
    return await this.previewManager.create(name, options);
  }

  async buildManifest(options = {}) {
    return await this.manifest.build({ ...options, write: options.write !== false });
  }

  async verifyManifest(options = {}) {
    return await this.manifest.verify(options);
  }

  async optimize(options = {}) {
    const manifest = await this.buildManifest({ refresh: options.refresh, write: true });
    const validations = [];
    if (options.validate !== false) {
      for (const entry of await this.list()) {
        validations.push({
          definition: entry.name,
          result: await this.lintNamed(entry.name, { story: 'successful' })
            .catch((error) => ({ ok: false, error: safeError(error) })),
        });
      }
    }
    return {
      ok: validations.every((item) => item.result.ok !== false),
      manifest,
      validations,
    };
  }

  async testSnapshots(options = {}) {
    return await this.snapshots.test(options);
  }

  async runScenario(definition, story = 'successful', options = {}) {
    const scenario = await this.loadStory(definition, story, options);
    return await this.scenarios.run(definition, { name: story, ...scenario }, options);
  }

  async createReceipt(result, options = {}) {
    await this.initialize();
    const transactionId = result?.transaction?.id
      || result?.payment?.id
      || result?.result?.id
      || result?.transactionId
      || result?.id
      || options.transactionId
      || null;
    if (transactionId && options.idempotent !== false) {
      const existing = await this.receipts.get(String(transactionId), {
        tenantId: options.tenantId || result?.tenantId || result?.transaction?.tenantId || null,
      });
      if (existing) return existing;
    }
    const snapshot = await this.projector.project(result, options);
    const stored = await this.receipts.put(snapshot, { replace: options.replace === true });
    await this.eventsBridge.emit('receipt:created', {
      receiptId: stored.id,
      transactionId: stored.transactionId,
      operationId: stored.operationId,
      provider: stored.provider,
      tenantId: stored.tenantId,
      data: {
        number: stored.number,
        status: stored.status,
        amount: stored.amount,
        currency: stored.currency,
      },
    });
    return stored;
  }

  async getReceipt(id) {
    return await this.receipts.require(id);
  }

  async listReceipts(options = {}) {
    return await this.receipts.list(options);
  }

  async verifyReceipt(input, options = {}) {
    const snapshot = typeof input === 'string' ? await this.receipts.require(input) : input;
    return this.integrity.verify(snapshot, options);
  }

  async renderReceipt(id, options = {}) {
    const snapshot = typeof id === 'string' ? await this.receipts.require(id) : id;
    const definition = await this.resolveReceiptDefinition(options.definition || null, snapshot, options);
    return await this.renderer.render(snapshot, definition, options);
  }

  async deliverReceipt(id, options = {}) {
    const snapshot = typeof id === 'string' ? await this.receipts.require(id) : id;
    const rendered = await this.renderReceipt(snapshot, options);
    return await this.delivery.deliver(snapshot, {
      ...options,
      html: rendered.html,
      text: rendered.text,
    });
  }

  async regenerateReceipt(transactionId, options = {}) {
    const transaction = await this.transaction(transactionId);
    if (!transaction) {
      throw new PaymentOperationDeniedError(`Payment transaction [${transactionId}] was not found.`, {
        code: 'PAYMENT_TRANSACTION_NOT_FOUND',
      });
    }
    return await this.createReceipt(transaction, {
      ...options,
      transactionId,
      idempotent: options.replace !== true,
      replace: options.replace === true,
    });
  }

  async transactions(options = {}) {
    await this.ready({ payment: true });
    const store = this.paymentManager?.paymentStore || this.paymentManager?.store;
    if (typeof store?.list === 'function') return redact(clone(await store.list(options)));
    if (typeof store?.find === 'function') {
      const cursor = store.find(options.filter || {});
      const rows = cursor?.sort?.(options.sort || { created_at: -1 })?.limit?.(options.limit || 100) || cursor;
      return redact(clone(rows?.toArray ? await rows.toArray() : rows));
    }
    return { ok: false, supported: false, reason: 'payment_store_list_unavailable' };
  }

  async transaction(id) {
    await this.ready({ payment: true });
    const store = this.paymentManager?.paymentStore || this.paymentManager?.store;
    for (const method of ['get', 'findById']) {
      if (typeof store?.[method] !== 'function') continue;
      const value = await store[method](id);
      if (value) return redact(clone(value));
    }
    if (typeof store?.findOne === 'function') {
      return redact(clone(await store.findOne({
        $or: [
          { id: String(id) },
          { operation_id: String(id) },
          { operationId: String(id) },
          { provider_id: String(id) },
          { providerId: String(id) },
        ],
      })));
    }
    return null;
  }

  async timelineFor(id, options = {}) {
    await this.ready({ payment: true });
    return await this.timeline.build(id, options);
  }

  async refunds(options = {}) {
    return await this.transactions({
      ...options,
      filter: { ...(options.filter || {}), operation: 'refund' },
    });
  }

  async disputesList(options = {}) {
    await this.ready({ payment: true });
    return await this.disputes.list(options);
  }

  async dispute(id, options = {}) {
    await this.ready({ payment: true });
    return await this.disputes.show(id, options);
  }

  async settlementsList(options = {}) {
    await this.ready({ payment: true });
    return await this.settlements.list(options);
  }

  async reconciliationPlan(options = {}) {
    await this.ready({ payment: true });
    return await this.reconciliation.plan(options);
  }

  async reconciliationApply(plan, options = {}) {
    await this.ready({ payment: true });
    return await this.reconciliation.apply(plan, options);
  }

  async requestApproval(operation, input, options = {}) {
    const plan = this.guard.plan(operation, input, options);
    return await this.approvals.request(plan, options);
  }

  async approveOperation(id, options = {}) {
    return await this.approvals.approve(id, options);
  }

  async rejectOperation(id, options = {}) {
    return await this.approvals.reject(id, options);
  }

  async webhookInspect(id) {
    await this.ready({ payment: true });
    const inbox = this.paymentManager?.webhookInbox;
    for (const method of ['get', 'find', 'findById']) {
      if (typeof inbox?.[method] !== 'function') continue;
      const value = await inbox[method](id);
      if (value) return { ok: true, webhook: redact(clone(value)) };
    }
    if (typeof inbox?.list === 'function') {
      const rows = await inbox.list({ id, limit: 1 });
      return { ok: true, webhook: redact(clone(Array.isArray(rows) ? rows[0] || null : rows)) };
    }
    return { ok: false, supported: false, reason: 'webhook_inbox_lookup_unavailable' };
  }

  async webhookVerifyFile(provider, file, headers = {}) {
    await this.ready({ payment: true });
    const rawBody = await readFile(file);
    const target = this.paymentManager?.webhooks || this.paymentManager?.webhookProcessor;
    for (const method of ['verify', 'verifySignature']) {
      if (typeof target?.[method] === 'function') {
        return { ok: true, verification: redact(clone(await target[method](provider, { rawBody, headers }))) };
      }
    }
    const descriptor = this.paymentManager?.registry?.descriptor?.(provider);
    const verifier = descriptor?.webhookVerifier
      || this.paymentManager?.registry?.get?.(provider)?.webhookVerifier;
    if (typeof verifier?.verify === 'function') {
      return { ok: true, verification: redact(clone(await verifier.verify({ rawBody, headers }))) };
    }
    return { ok: false, supported: false, reason: 'non_mutating_webhook_verify_unavailable' };
  }

  async ledgerTail(options = {}) {
    await this.ready({ payment: true });
    const ledger = this.paymentManager?.ledger;
    for (const method of ['entries', 'list', 'tail']) {
      if (typeof ledger?.[method] === 'function') {
        return { ok: true, entries: redact(clone(await ledger[method](options))) };
      }
    }
    return { ok: false, supported: false, reason: 'ledger_read_unavailable' };
  }

  async ledgerExport(file, options = {}) {
    const result = await this.ledgerTail(options);
    if (!result.ok) return result;
    const values = normalizeRows(result.entries).slice(0, Number(options.limit) || 100_000);
    const stream = createWriteStream(file, { flags: options.overwrite ? 'w' : 'wx', mode: 0o600 });
    try {
      for (const value of values) {
        if (!stream.write(`${JSON.stringify(redact(value))}\n`)) await once(stream, 'drain');
      }
      stream.end();
      await once(stream, 'close');
    } catch (error) {
      stream.destroy(error);
      throw error;
    }
    return { ok: true, file, count: values.length };
  }

  async providerInfo(options = {}) {
    await this.ready({ payment: true });
    const registry = this.paymentManager?.registry;
    const providers = registry?.list?.() || registry?.names?.() || [];
    const health = options.health === false ? null : await registry?.health?.();
    return { ok: true, providers: redact(clone(providers)), health: redact(clone(health)) };
  }

  async doctor(options = {}) {
    await this.initialize();
    const payment = options.payment === false
      ? null
      : await this.ready({ payment: true })
        .then(() => this.paymentManager?.doctor?.())
        .catch((error) => ({ ok: false, error: safeError(error) }));
    const manifest = await this.verifyManifest({ required: false }).catch((error) => ({ ok: false, error: safeError(error) }));
    return {
      ok: this.config.enabled && payment?.ok !== false && manifest?.ok !== false,
      studio: this.snapshot(),
      payment,
      manifest,
      recommendations: mutationRecommendations(this.config),
    };
  }

  async health() {
    await this.initialize();
    let payment = null;
    try {
      await this.ready({ payment: true });
      payment = await this.paymentManager?.health?.();
    } catch (error) {
      payment = { ok: false, error: safeError(error) };
    }
    return {
      ok: this.config.enabled && payment?.ok !== false,
      status: !this.config.enabled ? 'disabled' : (payment?.ok === false ? 'degraded' : 'ready'),
      payment,
      studio: this.snapshot(),
    };
  }

  metrics(options = {}) {
    const metrics = {
      definitions: this.registry.entries.size,
      initialized: this.initialized ? 1 : 0,
      serverListening: this.server?.server?.listening ? 1 : 0,
      receipts: this.receipts.snapshot(),
      payment: this.paymentManager?.metrics?.snapshot?.() || null,
    };
    if (options.prometheus !== true) return metrics;
    const prefix = 'rawnode_payment_studio';
    return [
      `# TYPE ${prefix}_definitions gauge`,
      `${prefix}_definitions ${metrics.definitions}`,
      `# TYPE ${prefix}_initialized gauge`,
      `${prefix}_initialized ${metrics.initialized}`,
      `# TYPE ${prefix}_server_listening gauge`,
      `${prefix}_server_listening ${metrics.serverListening}`,
      '',
    ].join('\n');
  }

  async startServer(options = {}) {
    await this.initialize();
    if (this.server) return this.server;
    this.server = new PaymentStudioServer({
      studio: this,
      host: options.host || this.config.server.host,
      port: options.port ?? this.config.server.port,
      token: options.token,
      requireToken: options.requireToken ?? this.config.server.requireToken,
      logger: this.logger,
    });
    await this.server.start();
    return this.server;
  }

  snapshot() {
    return {
      enabled: this.config.enabled,
      initialized: this.initialized,
      environment: this.config.environment,
      definitions: this.registry.entries.size,
      paymentManager: Boolean(this.paymentManager),
      receipts: this.receipts.snapshot(),
      cli: {
        mutationsEnabled: this.config.cli.mutationsEnabled,
        liveEnabled: this.config.cli.liveEnabled,
        allowedOperations: [...this.config.cli.allowedOperations],
        allowedProviders: [...this.config.cli.allowedProviders],
        requireApproval: this.config.cli.requireApproval,
        requireDistributedLock: this.config.cli.requireDistributedLock,
        requireAudit: this.config.cli.requireAudit,
      },
      server: this.server?.address || null,
    };
  }

  requirePaymentManager() {
    const manager = this.paymentManager || safeResolve(this.app, 'payment.manager');
    if (!manager) {
      throw new PaymentOperationDeniedError('RawNode PaymentManager is unavailable.', {
        code: 'PAYMENT_MANAGER_UNAVAILABLE',
      });
    }
    this.setPaymentManager(manager);
    return manager;
  }

  async resolveReceiptDefinition(input, snapshot, options = {}) {
    if (input instanceof ReceiptDefinition) return input;
    if (typeof input === 'function') return new input(snapshot, options.context || options);
    if (typeof input === 'string' && input) {
      const className = input.endsWith('Receipt') ? input : `${input}Receipt`;
      const candidates = [
        path.join(this.root, this.config.paths.receiptDefinitions, `${className}.js`),
        path.join(this.root, this.config.paths.receiptDefinitions, `${className}.mjs`),
      ];
      for (const file of candidates) {
        try {
          const imported = await importFile(file);
          const Definition = imported.default || imported[className];
          if (typeof Definition === 'function') return new Definition(snapshot, options.context || options);
        } catch (error) {
          if (error.code !== 'ERR_MODULE_NOT_FOUND' && error.code !== 'ENOENT') throw error;
        }
      }
      const files = await walk(path.join(this.root, this.config.paths.receiptDefinitions), {
        extensions: ['.js', '.mjs'],
      });
      const matched = files.find((file) => path.basename(file, path.extname(file)) === className);
      if (matched) {
        const imported = await importFile(matched);
        const Definition = imported.default || imported[className];
        if (typeof Definition === 'function') return new Definition(snapshot, options.context || options);
      }
    }
    return new ReceiptDefinition(snapshot, options.context || options);
  }

  async close() {
    if (this._closed) return;
    this._closed = true;
    await this.server?.close?.();
    this.server = null;
    this.registry.clear();
    this.storiesLoader.clear();
  }
}

function resolveRoot(explicit, app) {
  if (explicit) return path.resolve(explicit);
  for (const value of [app?.rootPath, app?.basePath]) {
    try {
      const resolved = typeof value === 'function' ? value.call(app) : value;
      if (resolved) return path.resolve(String(resolved));
    } catch {}
  }
  return process.cwd();
}

function normalizeConfig(input) {
  const environment = String(
    input.environment
      || process.env.PAYMENT_ENVIRONMENT
      || process.env.APP_ENV
      || process.env.NODE_ENV
      || 'sandbox',
  ).toLowerCase();
  const production = environment === 'production';
  return Object.freeze({
    enabled: parseBool(input.enabled ?? process.env.PAYMENT_STUDIO_ENABLED, true),
    strict: parseBool(input.strict ?? process.env.PAYMENT_STUDIO_STRICT, production),
    environment,
    paths: Object.freeze({
      definitions: input.paths?.definitions || process.env.PAYMENT_DEFINITIONS_PATH || 'app/Payments',
      receiptDefinitions: input.paths?.receiptDefinitions || process.env.PAYMENT_RECEIPT_DEFINITIONS_PATH || 'app/Payments/Receipts',
      policies: input.paths?.policies || 'app/Payments/Policies',
      listeners: input.paths?.listeners || 'app/Listeners',
      views: input.paths?.views || process.env.PAYMENT_VIEWS_PATH || 'resources/views/payment',
      stories: input.paths?.stories || process.env.PAYMENT_STORIES_PATH || 'resources/payment/stories',
      previews: input.paths?.previews || process.env.PAYMENT_PREVIEW_PATH || 'storage/framework/payment/previews',
      receipts: input.paths?.receipts || process.env.PAYMENT_RECEIPTS_PATH || 'storage/framework/payment/receipts',
      approvals: input.paths?.approvals || process.env.PAYMENT_APPROVALS_PATH || 'storage/app/private/payment/approvals',
      snapshots: input.paths?.snapshots || process.env.PAYMENT_SNAPSHOTS_PATH || 'tests/Payment/__snapshots__',
      manifest: input.paths?.manifest || process.env.PAYMENT_MANIFEST_PATH || 'storage/framework/payment/manifest.json',
      tests: input.paths?.tests || 'tests/Payment',
    }),
    discovery: Object.freeze({ discoverOnBoot: input.discovery?.discoverOnBoot !== false }),
    rendering: Object.freeze({ namespace: input.rendering?.namespace || 'payment' }),
    receipts: Object.freeze({
      driver: input.receipts?.driver
        || process.env.PAYMENT_RECEIPT_STORE
        || (production ? 'rawmongo' : 'filesystem'),
      collection: input.receipts?.collection || process.env.PAYMENT_RECEIPT_COLLECTION || 'payment_receipts',
      numberPrefix: input.receipts?.numberPrefix || process.env.PAYMENT_RECEIPT_PREFIX || 'RN',
      merchant: input.receipts?.merchant || {},
      integrity: Object.freeze({
        algorithm: input.receipts?.integrity?.algorithm
          || process.env.PAYMENT_RECEIPT_INTEGRITY_ALGORITHM
          || (process.env.PAYMENT_RECEIPT_INTEGRITY_KEY ? 'hmac-sha256' : 'sha256'),
        key: input.receipts?.integrity?.key || process.env.PAYMENT_RECEIPT_INTEGRITY_KEY || null,
        keyId: input.receipts?.integrity?.keyId || process.env.PAYMENT_RECEIPT_INTEGRITY_KEY_ID || null,
      }),
    }),
    approvals: Object.freeze({
      driver: input.approvals?.driver
        || process.env.PAYMENT_APPROVAL_STORE
        || (production ? 'rawmongo' : 'memory'),
      collection: input.approvals?.collection
        || process.env.PAYMENT_APPROVAL_COLLECTION
        || 'payment_operation_approvals',
      ttlMs: integer(input.approvals?.ttlMs || process.env.PAYMENT_APPROVAL_TTL_MS, 15 * 60_000, 1_000),
    }),
    cli: Object.freeze({
      mutationsEnabled: parseBool(input.cli?.mutationsEnabled ?? process.env.PAYMENT_CLI_MUTATIONS, false),
      liveEnabled: parseBool(input.cli?.liveEnabled ?? process.env.PAYMENT_CLI_LIVE, false),
      allowedOperations: Object.freeze(csv(input.cli?.allowedOperations ?? process.env.PAYMENT_CLI_ALLOWED_OPERATIONS)),
      allowedProviders: Object.freeze(csv(input.cli?.allowedProviders ?? process.env.PAYMENT_CLI_ALLOWED_PROVIDERS)),
      allowedEnvironments: Object.freeze(csv(
        input.cli?.allowedEnvironments ?? process.env.PAYMENT_CLI_ALLOWED_ENVIRONMENTS,
        ['sandbox', 'test', 'development'],
      )),
      requireReason: input.cli?.requireReason !== false,
      requireIdempotency: input.cli?.requireIdempotency !== false,
      requireApproval: parseBool(
        input.cli?.requireApproval ?? process.env.PAYMENT_CLI_REQUIRE_APPROVAL,
        production,
      ),
      maximumAmountMinor: Number(
        input.cli?.maximumAmountMinor
          || process.env.PAYMENT_CLI_MAX_AMOUNT_MINOR
          || Number.MAX_SAFE_INTEGER,
      ),
      lockTtlMs: integer(
        input.cli?.lockTtlMs || process.env.PAYMENT_CLI_LOCK_TTL_MS,
        60_000,
        1_000,
      ),
      requireDistributedLock: parseBool(
        input.cli?.requireDistributedLock ?? process.env.PAYMENT_CLI_REQUIRE_DISTRIBUTED_LOCK,
        production,
      ),
      requireAudit: parseBool(
        input.cli?.requireAudit ?? process.env.PAYMENT_CLI_REQUIRE_AUDIT,
        true,
      ),
    }),
    server: Object.freeze({
      host: input.server?.host || process.env.PAYMENT_STUDIO_HOST || '127.0.0.1',
      port: integer(input.server?.port ?? process.env.PAYMENT_STUDIO_PORT, 0, 0, 65_535),
      requireToken: parseBool(
        input.server?.requireToken ?? process.env.PAYMENT_STUDIO_REQUIRE_TOKEN,
        true,
      ),
    }),
    limits: Object.freeze({
      maxVariableBytes: integer(
        input.limits?.maxVariableBytes || process.env.PAYMENT_STUDIO_MAX_VARIABLE_BYTES,
        2 * 1024 * 1024,
        1_024,
      ),
      maxMetadataKeys: integer(
        input.limits?.maxMetadataKeys || process.env.PAYMENT_MAX_METADATA_KEYS,
        50,
        1,
      ),
      maxMetadataValueBytes: integer(
        input.limits?.maxMetadataValueBytes || process.env.PAYMENT_MAX_METADATA_VALUE_BYTES,
        500,
        1,
      ),
      maxHtmlBytes: integer(
        input.limits?.maxHtmlBytes || process.env.PAYMENT_RECEIPT_MAX_HTML_BYTES,
        1024 * 1024,
        1_024,
      ),
      maxTextBytes: integer(
        input.limits?.maxTextBytes || process.env.PAYMENT_RECEIPT_MAX_TEXT_BYTES,
        256 * 1024,
        1_024,
      ),
      renderTimeoutMs: integer(
        input.limits?.renderTimeoutMs || process.env.PAYMENT_RENDER_TIMEOUT_MS,
        10_000,
        100,
      ),
      maximumAmountMinor: Number(
        input.limits?.maximumAmountMinor
          || process.env.PAYMENT_MAX_AMOUNT_MINOR
          || Number.MAX_SAFE_INTEGER,
      ),
      timelineItems: integer(
        input.limits?.timelineItems || process.env.PAYMENT_TIMELINE_MAX_ITEMS,
        1_000,
        1,
        100_000,
      ),
    }),
  });
}

function synthesizeResult(envelope, story, override) {
  if (override) return override;
  const expected = story?.expected || {};
  const outcome = story?.fake?.outcome || 'success';
  const status = expected.status || (outcome === 'success' ? 'succeeded' : 'failed');
  const createdAt = '2026-01-01T00:00:00.000Z';
  return {
    id: `preview_${kebab(envelope.definition)}`,
    operationId: `preview_op_${kebab(envelope.definition)}`,
    provider: envelope.provider || 'fake',
    providerId: 'preview_provider_reference',
    status,
    amount: envelope.amount,
    currency: envelope.currency,
    refundedAmount: Number(expected.refundedAmount || 0),
    refunds: clone(expected.refunds || []),
    customer: envelope.customer,
    paymentMethod: { type: 'card', brand: 'visa', last4: '4242' },
    metadata: envelope.metadata,
    lineItems: story?.data?.lineItems || [],
    createdAt,
    paidAt: status === 'succeeded' ? '2026-01-01T00:00:01.000Z' : null,
  };
}

function normalizeRows(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.entries)) return value.entries;
  if (Array.isArray(value?.records)) return value.records;
  return [];
}

function mutationRecommendations(config) {
  const recommendations = [];
  if (!config.cli.mutationsEnabled) recommendations.push('CLI mutations are disabled, which is the recommended default.');
  if (config.cli.mutationsEnabled && !config.cli.allowedOperations.length) {
    recommendations.push('Set PAYMENT_CLI_ALLOWED_OPERATIONS before enabling live mutations.');
  }
  if (config.cli.mutationsEnabled && !config.cli.allowedProviders.length) {
    recommendations.push('Set PAYMENT_CLI_ALLOWED_PROVIDERS before enabling live mutations.');
  }
  if (config.environment === 'production' && !config.cli.requireApproval) {
    recommendations.push('Enable PAYMENT_CLI_REQUIRE_APPROVAL in production.');
  }
  return recommendations;
}

export default PaymentStudioManager;
