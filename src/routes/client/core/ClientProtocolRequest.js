'use strict';

export class ClientProtocolRequest {
  constructor(options = {}) {
    this.protocol = options.protocol || null;
    this.route = options.route || null;
    this.client = options.client || null;
    this.router = options.router || null;
    this.payload = options.payload;
    this.params = Object.freeze({ ...(options.params || {}) });
    this.event = options.event || null;
    this.path = options.path || null;
    this.lifecycle = options.lifecycle || null;
    this.meta = Object.freeze({ ...(options.meta || {}) });
    this.context = options.context || Object.create(null);
    this.receivedAt = options.receivedAt || Date.now();
    this.signal = options.signal || null;
  }

  input(key, fallback = null) {
    if (this.payload && typeof this.payload === 'object' && Object.prototype.hasOwnProperty.call(this.payload, key)) return this.payload[key];
    if (Object.prototype.hasOwnProperty.call(this.params, key)) return this.params[key];
    return fallback;
  }

  all() {
    if (this.payload && typeof this.payload === 'object') return { ...this.payload };
    return this.payload;
  }
}

export default ClientProtocolRequest;
