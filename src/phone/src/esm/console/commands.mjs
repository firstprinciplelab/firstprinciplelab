
'use strict';

export class PhoneDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'phone:doctor'; this.description = 'Inspect phone configuration, providers, reliability controls, and queue health.'; }
  async handle(options = {}) { const manager = this.app?.resolve?.('phone.manager') || this.app?.resolve?.('phone')?.manager; const report = await manager.doctor(); if (options.json !== false) return report; return report; }
}
export class PhoneProvidersCommand {
  constructor(app) { this.app = app; this.signature = 'phone:providers'; this.description = 'List configured phone providers and capabilities.'; }
  async handle() { const manager = this.app?.resolve?.('phone.manager') || this.app?.resolve?.('phone')?.manager; return manager.registry.metadata(); }
}
export class PhoneQueueWorkCommand {
  constructor(app) { this.app = app; this.signature = 'phone:queue:work'; this.description = 'Start a phone queue worker.'; }
  async handle(options = {}) { const manager = this.app?.resolve?.('phone.manager') || this.app?.resolve?.('phone')?.manager; const worker = manager.createWorker(options); await worker.start(); return worker; }
}
export class PhoneSendCommand {
  constructor(app) { this.app = app; this.signature = 'phone:send {to} {message}'; this.description = 'Send a phone message through the configured delivery pipeline.'; }
  async handle(to, message, options = {}) { const manager = this.app?.resolve?.('phone.manager') || this.app?.resolve?.('phone')?.manager; return manager.send({ to, message, provider: options.provider, idempotencyKey: options.idempotencyKey }); }
}
export const PHONE_COMMANDS = Object.freeze([PhoneDoctorCommand, PhoneProvidersCommand, PhoneQueueWorkCommand, PhoneSendCommand]);
