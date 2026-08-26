'use strict';

import { EventEmitter } from 'node:events';
import { createEditorConfig } from '../config/EditorConfig.js';
import { createDefaultEditorSchema } from '../core/Schema.js';
import { createEditorDocument } from '../core/Document.js';
import { EditorEngine } from '../core/EditorEngine.js';
import { EditorAuthorizer } from '../security/EditorAuthorizer.js';
import { MemoryEditorRepository } from './MemoryEditorRepository.js';
import { MemoryEditorHistoryRepository } from './MemoryEditorHistoryRepository.js';
import { MemoryEditorOutboxRepository } from './MemoryEditorOutboxRepository.js';
import { DeterministicEditorIdGenerator } from './DeterministicEditorIdGenerator.js';
import { FakeClock } from './FakeClock.js';

class TestEventBus extends EventEmitter {
  dispatch(event, ...args) { return this.emit(event, ...args); }
  dispatchDeferred(event, ...args) { queueMicrotask(() => this.emit(event, ...args)); }
}

export class EditorFactory {
  constructor(options = {}) {
    this.clock = options.clock || new FakeClock(options.startTime);
    this.ids = options.idGenerator || new DeterministicEditorIdGenerator({ seed: options.seed || 'editor' });
    this.config = createEditorConfig({
      profile: 'testing',
      cache: { enabled: false },
      outbox: { enabled: true, worker: false, dispatchImmediate: false },
      observability: { audit: true, enabled: true },
      ...(options.config || {}),
    });
    this.repository = options.repository || new MemoryEditorRepository(options.repositoryOptions);
    this.history = options.history || new MemoryEditorHistoryRepository();
    this.outbox = options.outbox === false ? null : (options.outbox || new MemoryEditorOutboxRepository());
    this.events = options.events || new TestEventBus();
    this.schema = options.schema || createDefaultEditorSchema({
      compile: false,
      version: this.config.schema.version,
      unknownBlockPolicy: this.config.schema.unknownBlockPolicy,
      duplicateRegistration: this.config.schema.duplicateRegistration,
      security: this.config.security,
      limits: this.config.security.limits,
      codeTheme: this.config.rendering.codeTheme,
      idGenerator: this.ids,
    });
    if (typeof options.extendSchema === 'function') options.extendSchema(this.schema);
    if (this.config.schema.freezeAfterBoot && !this.schema.compiled) this.schema.compile();
    this.authorizer = options.authorizer || new EditorAuthorizer({ defaultAuthorization: 'allow' });
    this.engine = options.engine || new EditorEngine({
      config: this.config,
      schema: this.schema,
      repository: this.repository,
      history: this.history,
      outbox: this.outbox,
      events: this.events,
      authorizer: this.authorizer,
      logger: options.logger || { info() {}, warn() {}, error() {}, debug() {} },
    });
  }

  context(overrides = {}) {
    return {
      actorId: overrides.actorId ?? 'test-actor',
      actor: overrides.actor ?? { id: overrides.actorId ?? 'test-actor', roles: ['tester'] },
      tenantId: overrides.tenantId,
      workspaceId: overrides.workspaceId,
      requestId: overrides.requestId ?? this.ids.create('req'),
      traceId: overrides.traceId ?? this.ids.create('trace'),
      transport: overrides.transport ?? 'test',
      signal: overrides.signal,
      ...overrides,
    };
  }

  leaf(text = '', marks = {}) {
    return { text: String(text), ...marks };
  }

  block(type = 'paragraph', input = {}) {
    const id = input.id || this.ids.create('blk');
    if (type === 'image') return this.schema.normalizeBlock({ id, type, src: input.src || '/test.png', alt: input.alt || '', ...input });
    if (type === 'code') return this.schema.normalizeBlock({ id, type, code: input.code || input.text || '', attrs: input.attrs || {}, ...input });
    const children = input.children || [this.leaf(input.text || '', input.marks || {})];
    return this.schema.normalizeBlock({ id, type, children, ...input });
  }

  document(input = {}) {
    const id = input.id || this.ids.create('doc');
    return createEditorDocument({
      id,
      title: input.title || 'Test document',
      blocks: input.blocks || [this.block('paragraph', { text: input.text || '' })],
      createdAt: input.createdAt || this.clock.iso(),
      updatedAt: input.updatedAt || this.clock.iso(),
      ...input,
    }, this.schema, this.context(input.context || {}));
  }

  operation(type = 'update_block', input = {}) {
    return {
      id: input.id || this.ids.create('op'),
      type,
      baseVersion: Number.isFinite(Number(input.baseVersion)) ? Number(input.baseVersion) : 0,
      ...input,
    };
  }

  async create(input = {}, context = {}) {
    return this.engine.create(this.document(input), this.context(context));
  }

  async apply(documentId, operation, context = {}) {
    return this.engine.apply(documentId, operation, this.context(context));
  }

  async close() {
    await this.engine.close();
  }
}

export function createEditorTestHarness(options = {}) {
  return new EditorFactory(options);
}
