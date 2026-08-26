'use strict';

import { cloneSafe, deepFreeze, sha256 } from '../intelligence/support.js';
import { StylePatchEnvelope } from './StylePatchEnvelope.js';
import { StylePatchValidator } from './StylePatchValidator.js';
import { STYLE_PATCH_DELIVERY, StylePatchJournal } from './StylePatchJournal.js';

export class StylePatchReconciler {
  constructor(options = {}) {
    this.validator = options.validator || new StylePatchValidator(options);
    this.journal = options.journal || new StylePatchJournal(options);
    this.handlers = new Map(Object.entries(options.handlers || {}));
    this.currentRevision = options.currentRevision || null;
    this.snapshot = typeof options.snapshot === 'function' ? options.snapshot : defaultSnapshot;
    this.restore = typeof options.restore === 'function' ? options.restore : defaultRestore;
  }

  register(type, handler) { if (typeof handler !== 'function') throw new TypeError('Style patch handler must be a function.'); this.handlers.set(String(type), handler); return this; }

  async apply(target, input, context = {}) {
    const envelope = input instanceof StylePatchEnvelope ? input : new StylePatchEnvelope(input, { maxBytes: this.validator.maxBytes });
    const existing = this.journal.get(envelope.idempotencyKey);
    if (existing?.state === STYLE_PATCH_DELIVERY.APPLIED || existing?.state === STYLE_PATCH_DELIVERY.ACKNOWLEDGED) return deepFreeze({ ok: true, deduplicated: true, state: existing.state, revision: this.currentRevision, envelope });
    const report = this.validator.validate(envelope, { ...context, currentRevision: context.currentRevision || this.currentRevision });
    if (!report.ok) { this.journal.record(envelope.idempotencyKey, STYLE_PATCH_DELIVERY.REJECTED, { issues: report.issues }); return deepFreeze({ ok: false, state: STYLE_PATCH_DELIVERY.REJECTED, issues: report.issues, envelope }); }
    this.journal.record(envelope.idempotencyKey, STYLE_PATCH_DELIVERY.APPLYING);
    const before = await this.snapshot(target, context);
    try {
      for (const operation of envelope.operations) await this._applyOperation(target, operation, { ...context, envelope });
      this.currentRevision = envelope.targetRevision || { sequence: (this.currentRevision?.sequence || 0) + 1, hash: sha256(envelope.operations) };
      this.journal.record(envelope.idempotencyKey, STYLE_PATCH_DELIVERY.APPLIED, { revision: this.currentRevision });
      return deepFreeze({ ok: true, state: STYLE_PATCH_DELIVERY.APPLIED, revision: this.currentRevision, envelope });
    } catch (error) {
      try { await this.restore(target, before, context); this.journal.record(envelope.idempotencyKey, STYLE_PATCH_DELIVERY.ROLLED_BACK, { error: error.message }); return deepFreeze({ ok: false, state: STYLE_PATCH_DELIVERY.ROLLED_BACK, error: publicError(error), envelope }); }
      catch (rollbackError) { this.journal.record(envelope.idempotencyKey, STYLE_PATCH_DELIVERY.OUTCOME_UNKNOWN, { error: error.message, rollbackError: rollbackError.message }); return deepFreeze({ ok: false, state: STYLE_PATCH_DELIVERY.OUTCOME_UNKNOWN, error: publicError(error), rollbackError: publicError(rollbackError), envelope }); }
    }
  }

  async _applyOperation(target, operation, context) {
    const handler = this.handlers.get(operation.type);
    if (handler) return await handler(target, operation, context);
    return defaultOperation(target, operation);
  }
}

function defaultSnapshot(target) { return cloneSafe(target); }
function defaultRestore(target, snapshot) { for (const key of Object.keys(target || {})) delete target[key]; Object.assign(target, cloneSafe(snapshot)); }
function defaultOperation(target, operation) {
  target.sheets ||= {};
  target.tokens ||= {};
  target.themes ||= {};
  switch (operation.type) {
    case 'sheet.add': case 'sheet.replace': target.sheets[operation.sheetId] = { cssText: operation.cssText, hash: operation.hash || null, owner: operation.owner || null }; return;
    case 'sheet.remove': delete target.sheets[operation.sheetId]; return;
    case 'token.set': target.tokens[operation.name] = operation.value; return;
    case 'token.remove': delete target.tokens[operation.name]; return;
    case 'theme.activate': target.activeTheme = operation.theme; return;
    case 'owner.invalidate': target.invalidatedOwners ||= []; target.invalidatedOwners.push(operation.owner); return;
    case 'release.apply': target.release = operation.release; return;
    case 'release.rollback': target.release = operation.previousRelease || null; return;
    default: throw Object.assign(new Error(`No reconciler handler for '${operation.type}'.`), { code: 'CSS_PATCH_HANDLER_MISSING', operation });
  }
}
function publicError(error) { return { name: error?.name || 'Error', code: error?.code || null, message: error?.message || String(error) }; }
export default StylePatchReconciler;
