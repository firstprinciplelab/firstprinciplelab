'use strict';
import { redact } from '../support/index.js';
export class PhoneInboundOperations {
  constructor(options = {}) { this.inbound = options.inbound || null; this.router = options.router || null; }
  async list(options = {}) { for(const method of ['list','all','recent']) if(typeof this.inbound?.[method]==='function') return redact(await this.inbound[method](options)); return { messages: [] }; }
  async show(id) { for(const method of ['get','find','findById']) if(typeof this.inbound?.[method]==='function') return redact(await this.inbound[method](id)); return null; }
  async replay(id, options = {}) { for(const method of ['replay','processStored','dispatchStored']) if(typeof this.inbound?.[method]==='function') return redact(await this.inbound[method](id, options)); throw new Error('Inbound processor does not expose replay().'); }
  keywords() { const routes=this.router?.routes || this.router?.handlers || this.router?.keywords; if(routes instanceof Map) return Array.from(routes.keys()); if(Array.isArray(routes)) return routes; return []; }
  async test(keyword, payload = {}) { for(const method of ['route','dispatch','handle']) if(typeof this.router?.[method]==='function') return redact(await this.router[method](String(keyword), payload)); return { matched: false, keyword }; }
}
export default PhoneInboundOperations;
