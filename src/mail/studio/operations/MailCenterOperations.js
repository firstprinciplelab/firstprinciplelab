'use strict';

class MailCenterOperations {
  constructor(center = null, options = {}) { this.center = center; this.resolve = typeof options.resolve === 'function' ? options.resolve : null; }
  setCenter(center) { this.center = center; return this; }
  _require() { if (!this.center && this.resolve) this.center = this.resolve(); if (!this.center) throw new Error('RawNode Mail Center is not configured.'); return this.center; }
  async doctor() {
    const center = this._require();
    const checks = {};
    for (const [name, service] of Object.entries({ mailbox: center.mailbox, dispatch: center.dispatch, inbound: center.inbound, uploads: center.uploads, realtime: center.realtime, tickets: center.tickets })) {
      checks[name] = { available: !!service, methods: service ? Object.getOwnPropertyNames(Object.getPrototypeOf(service)).filter((key) => key !== 'constructor' && typeof service[key] === 'function') : [] };
    }
    return { ok: Object.values(checks).every((check) => check.available), checks, checkedAt: new Date().toISOString() };
  }
  async stats() { const center = this._require(); return center.stats?.() || center.snapshot?.() || this.doctor(); }
  async prune(options = {}) { const center = this._require(); return center.prune?.(options) || center.mailbox?.prune?.(options) || { ok: false, reason: 'unsupported' }; }
  async reindex(options = {}) { const center = this._require(); return center.reindex?.(options) || center.mailbox?.reindex?.(options) || center.mailbox?.rebuildIndex?.(options) || { ok: false, reason: 'unsupported' }; }
  async verifyAttachments(options = {}) { const center = this._require(); return center.uploads?.verify?.(options) || center.uploads?.doctor?.(options) || { ok: false, reason: 'unsupported' }; }
  async pruneAttachments(options = {}) { const center = this._require(); return center.uploads?.prune?.(options) || { ok: false, reason: 'unsupported' }; }
  async realtimeDoctor(options = {}) { const center = this._require(); return center.realtime?.doctor?.(options) || center.realtime?.health?.(options) || { ok: !!center.realtime, available: !!center.realtime }; }
}

module.exports = MailCenterOperations;
module.exports.MailCenterOperations = MailCenterOperations;
