'use strict';
export default class MarketingConsentPolicy {
  async evaluate(message, context = {}) {
    return { ok: context.consent === true || context.consent?.granted === true, reason: 'Marketing consent is required.' };
  }
}
