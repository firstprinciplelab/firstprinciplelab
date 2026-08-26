'use strict';

import { EventEmitter } from 'node:events';
import { createSecurity } from '../createSecurity.js';
import { MemoryAuditSink } from '../audit/sinks/MemoryAuditSink.js';

export class SecurityTestHarness {
  constructor(options = {}) {
    this.events = options.events || new EventEmitter();
    this.auditSink = options.auditSink || new MemoryAuditSink({ maxItems: options.auditItems || 10_000 });
    this.security = options.security || createSecurity({
      app: options.app || null,
      events: this.events,
      auditSinks: [this.auditSink],
      configuration: {
        profile: options.profile || 'compat',
        audit: { enabled: true, sinks: ['memory'], chain: { enabled: options.auditChain !== false, key: options.auditKey || 'test-audit-key-test-audit-key' } },
        posture: { runOnBoot: false },
        cluster: { enabled: false },
        context: { fingerprintKey: options.fingerprintKey || 'test-fingerprint-key-test-fingerprint' },
        studio: { enabled: true, mutations: true, mutationToken: 'test-token' },
        ...(options.configuration || {}),
      },
    });
  }

  async start() { await this.security.start({ posture: false, cluster: false }); return this; }
  async context(overrides = {}) { return await this.security.context({ operation: 'test.operation', actor: { id: 'test-user' }, subject: { id: 'test-user' }, assurance: { authenticated: true, secureTransport: true }, network: { ip: '127.0.0.1' }, ...overrides }); }
  async evaluate(operation = 'test.operation', policies = ['authenticated'], overrides = {}) { const context = await this.context({ operation, ...overrides }); return await this.security.evaluate(operation, context, { policies, global: false, capabilities: false }); }
  audits() { return this.auditSink.all(); }
  async close() { await this.security.close(); }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export default SecurityTestHarness;
