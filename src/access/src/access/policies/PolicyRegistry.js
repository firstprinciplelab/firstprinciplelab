'use strict';

function policyKey(modelOrClass) {
  if (typeof modelOrClass === 'string') return modelOrClass;
  if (typeof modelOrClass === 'function') return modelOrClass.name;
  return modelOrClass?.constructor?.name || null;
}

function methodForAbility(ability) {
  const parts = String(ability || '').split(/[.:]/).filter(Boolean);
  const last = parts[parts.length - 1] || ability;
  return last.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

export class PolicyRegistry {
  constructor(app = null) {
    this.app = app;
    this.policies = new Map();
  }

  register(modelOrClass, Policy) {
    const key = policyKey(modelOrClass);
    if (!key) throw new Error('Access.policy(model, policy): model key could not be determined.');
    this.policies.set(key, Policy);
    return this;
  }

  get(modelOrClass) {
    const key = policyKey(modelOrClass);
    const Policy = key ? this.policies.get(key) : null;
    if (!Policy) return null;
    if (typeof Policy === 'function') return new Policy(this.app);
    return Policy;
  }

  async inspect(user, ability, subject, context = {}) {
    const policy = this.get(subject);
    if (!policy) return null;

    const before = typeof policy.before === 'function' ? await policy.before(user, ability, subject, context) : undefined;
    if (before !== undefined && before !== null) return { allowed: before === true, source: 'policy.before' };

    const method = methodForAbility(ability);
    let result;
    if (typeof policy[method] === 'function') result = await policy[method](user, subject, context);
    else if (typeof policy.can === 'function') result = await policy.can(user, ability, subject, context);
    else return null;

    const after = typeof policy.after === 'function' ? await policy.after(user, ability, subject, result, context) : undefined;
    if (after !== undefined && after !== null) return { allowed: after === true, source: 'policy.after' };
    return { allowed: result === true || result?.allowed === true, source: `policy.${method}` };
  }
}

export default PolicyRegistry;
