'use strict';

export class DeliveryPolicy {
  constructor(policies = []) { this.policies = [...policies].filter(Boolean); }
  use(policy) { if (!policy || typeof policy.evaluate !== 'function') throw new TypeError('Phone delivery policy must expose evaluate()'); this.policies.push(policy); return this; }
  async evaluate(message, context = {}) { const results = []; for (const policy of this.policies) results.push(await policy.evaluate(message, context)); return results; }
}
export default DeliveryPolicy;
