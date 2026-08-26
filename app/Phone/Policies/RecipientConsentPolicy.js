'use strict';
export default class RecipientConsentPolicy {
  async evaluate(_message, context = {}) { return { ok: context.consent !== false }; }
}
