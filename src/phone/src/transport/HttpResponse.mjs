'use strict';

export class HttpResponse {
  constructor(data = {}) {
    this.statusCode = Number(data.statusCode || 0);
    this.statusMessage = data.statusMessage || '';
    this.headers = Object.freeze({ ...(data.headers || {}) });
    this.body = data.body;
    this.rawBody = data.rawBody || Buffer.alloc(0);
    this.durationMs = Number(data.durationMs || 0);
    this.requestId = data.requestId || null;
    Object.freeze(this);
  }
  ok() { return this.statusCode >= 200 && this.statusCode < 300; }
  header(name) { return this.headers[String(name).toLowerCase()]; }
}

export default HttpResponse;
