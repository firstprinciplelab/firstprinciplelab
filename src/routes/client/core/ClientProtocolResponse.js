'use strict';

export class ClientProtocolResponse {
  constructor(options = {}) {
    this.request = options.request || null;
    this.router = options.router || null;
    this.adapter = options.adapter || null;
    this.replyHandle = options.replyHandle || null;
    this.replied = false;
    this.value = undefined;
  }

  async reply(value) {
    if (this.replied) return this.value;
    this.replied = true;
    this.value = value;
    if (typeof this.replyHandle === 'function') return await this.replyHandle(value);
    return value;
  }

  async send(route, payload, options = {}) {
    return await this.router.route(route).send(payload, options);
  }

  async request(route, payload, options = {}) {
    return await this.router.route(route).request(payload, options);
  }
}

export default ClientProtocolResponse;
