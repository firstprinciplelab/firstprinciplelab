'use strict';
import { CacheStudioEventEnvelope } from './CacheStudioEventEnvelope.js';
import { resolveService } from '../support/index.js';
export class CacheStudioEventBridge {
  constructor(options = {}) { this.app = options.app || null; this.events = options.events || null; }
  dispatcher() { return this.events || resolveService(this.app, ['events','event.dispatcher'], null); }
  async dispatch(type, payload = {}, options = {}) { const event = new CacheStudioEventEnvelope(type, payload, options); const dispatcher = this.dispatcher(); if (typeof dispatcher?.dispatch === 'function') await dispatcher.dispatch(type, event, options); else dispatcher?.emit?.(type, event); return event; }
}
export default CacheStudioEventBridge;
