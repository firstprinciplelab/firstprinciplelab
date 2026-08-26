'use strict';
import { redact } from '../support/index.js';
export class SdspaStudioEventBridge {
  constructor(options = {}) { this.app = options.app || null; this.events = options.events || null; }
  setEvents(events) { this.events = events; return this; }
  async dispatch(name, payload = {}, options = {}) { const events = this.events || (() => { try { return this.app?.resolve?.('events'); } catch { return null; } })(); const safe = redact(payload); if (typeof events?.dispatch === 'function') return await events.dispatch(name, safe, options); if (typeof events?.emit === 'function') return events.emit(name, safe); return false; }
}
export default SdspaStudioEventBridge;
