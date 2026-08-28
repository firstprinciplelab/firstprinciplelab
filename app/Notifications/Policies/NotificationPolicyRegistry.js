'use strict';

export class NotificationPolicyRegistry {
  constructor() { this.policies = new Map(); }
  register(event, policy) {
    const key = String(event || '').trim();
    if (!key || typeof policy !== 'function') throw new TypeError('Notification policy requires an event and function.');
    if (this.policies.has(key)) throw new Error(`Notification policy '${key}' is already registered.`);
    this.policies.set(key, policy);
    return this;
  }
  async plan(message, context = {}) {
    const policy = this.policies.get(message.event) || this.policies.get('*') || null;
    return policy ? await policy(message, context) : null;
  }
  snapshot() { return Object.freeze({ events: [...this.policies.keys()].sort() }); }
}

export default NotificationPolicyRegistry;
