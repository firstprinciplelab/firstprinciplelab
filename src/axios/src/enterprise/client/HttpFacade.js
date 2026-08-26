'use strict';

import { RequestBuilder } from './RequestBuilder.js';

export class HttpFacade {
  constructor(manager) { this.manager = manager; }
  client(name = undefined) { return this.manager.client(name); }
  pending(name = undefined) { return new RequestBuilder(this.client(name)); }
  withOptions(options = {}, name = undefined) { return this.pending(name).withOptions(options); }
  withHeaders(headers, name = undefined) { return this.pending(name).withHeaders(headers); }
  replaceHeaders(headers, name = undefined) { return this.pending(name).replaceHeaders(headers); }
  accept(value, name = undefined) { return this.pending(name).accept(value); }
  acceptJson(name = undefined) { return this.pending(name).acceptJson(); }
  asJson(name = undefined) { return this.pending(name).asJson(); }
  asForm(name = undefined) { return this.pending(name).asForm(); }
  withToken(token, type = 'Bearer', name = undefined) { return this.pending(name).withToken(token, type); }
  withBasicAuth(username, password = '', name = undefined) { return this.pending(name).withBasicAuth(username, password); }
  timeout(value, name = undefined) { return this.pending(name).timeout(value); }
  connectTimeout(value, name = undefined) { return this.pending(name).connectTimeout(value); }
  retry(attempts, delay, when, name = undefined) { return this.pending(name).retry(attempts, delay, when); }
  baseUrl(value, name = undefined) { return this.pending(name).baseUrl(value); }
  beforeSending(callback, name = undefined) { return this.pending(name).beforeSending(callback); }
  request(config, name = undefined) { return this.client(name).request(config); }
  get(url, options = {}, name = undefined) { return this.client(name).get(url, options); }
  head(url, options = {}, name = undefined) { return this.client(name).head(url, options); }
  options(url, options = {}, name = undefined) { return this.client(name).options(url, options); }
  post(url, data, options = {}, name = undefined) { return this.client(name).post(url, data, options); }
  put(url, data, options = {}, name = undefined) { return this.client(name).put(url, data, options); }
  patch(url, data, options = {}, name = undefined) { return this.client(name).patch(url, data, options); }
  delete(url, data, options = {}, name = undefined) { return this.client(name).delete(url, data, options); }
  pool(requests, options = {}, name = undefined) { return this.client(name).pool(requests, options); }
  async close(options = {}) { await this.manager.close(options); }
  diagnostics() { return this.manager.diagnostics(); }
  health() { return this.manager.health(); }
}

export function createHttpFacade(manager) { return new HttpFacade(manager); }
