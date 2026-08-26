'use strict';
import { redact } from '../support/index.js';
export class PhoneDeliveryInspector {
  constructor(options = {}) { this.receipts=options.receipts||null; this.messages=options.messages||null; }
  async messages(options={}) { for(const method of ['listMessages','list','all']) if(typeof this.messages?.[method]==='function') return redact(await this.messages[method](options)); if(typeof this.receipts?.listMessages==='function') return redact(await this.receipts.listMessages(options)); return { messages: [] }; }
  async message(id) { for(const target of [this.messages,this.receipts]) for(const method of ['getMessage','get','find']) if(typeof target?.[method]==='function') { const value=await target[method](id); if(value) return redact(value); } return null; }
  async receipts(options={}) { for(const method of ['listReceipts','list','all']) if(typeof this.receipts?.[method]==='function') return redact(await this.receipts[method](options)); return { receipts: [] }; }
  async receipt(id) { for(const method of ['getReceipt','get','find']) if(typeof this.receipts?.[method]==='function') return redact(await this.receipts[method](id)); return null; }
  async reconcile(messageId, options={}) { for(const method of ['reconcile','reconcileMessage','repair']) if(typeof this.receipts?.[method]==='function') return redact(await this.receipts[method](messageId, options)); return { ok:true, messageId, changed:false, unavailable:true }; }
}
export default PhoneDeliveryInspector;
