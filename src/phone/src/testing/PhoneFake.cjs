"use strict";

const { Phone } = require('../Phone.cjs');
const { FakeProvider } = require('./FakeProvider.cjs');

class PhoneFake extends Phone {
  constructor(options = {}) {
    const provider = options.provider || new FakeProvider(options);
    super({
      profile: options.profile || 'production',
      defaultProvider: provider.name,
      fallbackProviders: [],
      providers: { [provider.name]: {} },
      customProviders: { [provider.name]: provider },
      queueStore: options.queueStore,
      security: { strictPhoneNumbers: false, ...(options.security || {}) },
      webhooks: { requireSignature: false },
      verification: { secret: options.verificationSecret || 'rawnode-phone-test-secret' },
      hooks: { errorPolicy: 'isolate' },
      ...options.managerOptions,
    });
    this.fakeProvider = provider;
  }

  sent() { return this.fakeProvider.sent.slice(); }
  assertSent(predicate, message = 'Expected phone message was not sent.') {
    const matches = typeof predicate === 'function'
      ? this.fakeProvider.sent.some((entry) => predicate(entry.message, entry.context))
      : this.fakeProvider.sent.some((entry) => entry.message.to === predicate);
    if (!matches) throw new Error(message);
    return this;
  }
  assertNothingSent() { if (this.fakeProvider.sent.length) throw new Error(`Expected no phone messages, but ${this.fakeProvider.sent.length} were sent.`); return this; }
  reset() { this.fakeProvider.reset(); return this; }
}

module.exports = { PhoneFake };
