
'use strict';

import assert from 'node:assert/strict';
import { Phone } from '../Phone.mjs';
import { FakeProvider } from './FakeProvider.mjs';

export class PhoneFake {
  constructor(options = {}) {
    this.provider = options.provider || new FakeProvider({ name: options.name || 'fake', ...options });
    this.phone = new Phone({ profile: 'production', defaultProvider: this.provider.name, providers: { [this.provider.name]: {} }, customProviders: { [this.provider.name]: this.provider }, retryOptions: { attempts: 1, delay: 0 }, logger: options.logger || { log() {}, info() {}, warn() {}, error() {}, debug() {} } });
  }
  get sent() { return this.provider.sent; }
  sendSMS(...args) { return this.phone.sendSMS(...args); }
  sendDetailed(...args) { return this.phone.sendDetailed(...args); }
  to(...args) { return this.phone.to(...args); }
  assertSent(countOrPredicate = 1) {
    if (typeof countOrPredicate === 'function') assert.ok(this.sent.some(({ message }) => countOrPredicate(message)), 'Expected a matching phone message to be sent');
    else assert.equal(this.sent.length, Number(countOrPredicate), `Expected ${countOrPredicate} phone messages, received ${this.sent.length}`);
    return this;
  }
  assertSentTo(recipient) { assert.ok(this.sent.some(({ message }) => message.to.includes(String(recipient))), `Expected a phone message to ${recipient}`); return this; }
  assertNothingSent() { assert.equal(this.sent.length, 0, 'Expected no phone messages to be sent'); return this; }
  reset() { this.provider.reset(); return this; }
  close() { return this.phone.close(); }
}

export function createPhoneFake(options = {}) { return new PhoneFake(options); }
export default PhoneFake;
