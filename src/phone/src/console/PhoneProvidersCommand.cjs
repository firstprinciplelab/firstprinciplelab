"use strict";
class PhoneProvidersCommand {
  constructor(app) { this.app = app; this.signature = 'phone:providers'; this.description = 'List configured phone providers and capabilities.'; }
  async handle() {
    const phone = this.app.resolve('phone');
    return phone.manager.providerNames().map((name) => ({ name, capabilities: Array.from(phone.provider(name).capabilities?.() || []) }));
  }
}
module.exports = { PhoneProvidersCommand };
