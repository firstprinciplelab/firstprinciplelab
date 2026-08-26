'use strict';
import { redact } from '../support/index.js';
export class PhoneVerificationOperations {
  constructor(manager = null) { this.manager = manager; }
  async status(id) { for(const method of ['status','get','find']) if(typeof this.manager?.[method]==='function') return redact(await this.manager[method](id)); return null; }
  async expire(id, options = {}) { for(const method of ['expire','revoke','delete']) if(typeof this.manager?.[method]==='function') return redact(await this.manager[method](id, options)); throw new Error('Verification manager does not expose expire().'); }
}
export default PhoneVerificationOperations;
