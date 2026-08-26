'use strict';
import { resolveService } from '../support/index.js';
export class DataEventBridge { constructor(options = {}) { this.app = options.app || null; this.events = options.events || null; } dispatcher() { return this.events || resolveService(this.app, ['events','event.dispatcher'], null); } async dispatch(event, payload, options = {}) { const bus = this.dispatcher(); if (typeof bus?.dispatch === 'function') return await bus.dispatch(event, payload, options); if (typeof bus?.emit === 'function') return bus.emit(event, payload); return false; } }
export default DataEventBridge;
