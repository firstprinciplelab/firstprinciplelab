'use strict';
import { maskPhone, normalizePhoneNumber, redact } from '../support/index.js';
export class PhoneSuppressionOperations {
  constructor(manager = null) { this.manager = manager; }
  _require() { if (!this.manager) throw new Error('Phone suppression manager is not configured.'); return this.manager; }
  async list(options = {}) { const m=this._require(); for(const method of ['list','all','entries']) if(typeof m[method]==='function') return redact(await m[method](options)); return { entries: [] }; }
  async add(recipient, options = {}) { const value=normalizePhoneNumber(recipient); const m=this._require(); for(const method of ['add','suppress','block']) if(typeof m[method]==='function') return redact(await m[method](value, options)); throw new Error('Suppression manager does not expose add().'); }
  async remove(recipient, options = {}) { const value=normalizePhoneNumber(recipient); const m=this._require(); for(const method of ['remove','unsuppress','allow']) if(typeof m[method]==='function') return redact(await m[method](value, options)); throw new Error('Suppression manager does not expose remove().'); }
  async check(recipient, options = {}) { const value=normalizePhoneNumber(recipient); const m=this._require(); for(const method of ['check','isSuppressed','has']) if(typeof m[method]==='function') { const result=await m[method](value, options); const suppressed=typeof result==='boolean' ? result : result?.suppressed === true || result?.blocked === true || result?.exists === true; return { recipient: maskPhone(value), suppressed, details: redact(result) }; } return { recipient: maskPhone(value), suppressed: false, unavailable: true }; }
}
export default PhoneSuppressionOperations;
