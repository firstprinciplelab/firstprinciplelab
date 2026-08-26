'use strict';

import { MultipartBuilder } from '../codecs/MultipartBuilder.js';
import { deepMerge } from '../support/object.js';

export class RequestBuilder {
  constructor(client, options = {}) { this.client = client; this.options = { ...options, headers: { ...(options.headers || {}) } }; }
  _with(overrides) { return new RequestBuilder(this.client, deepMerge(this.options, overrides)); }
  withOptions(options = {}) { return this._with(options); }
  baseUrl(baseURL) { return this._with({ baseURL }); }
  withHeaders(headers = {}) { return this._with({ headers: { ...this.options.headers, ...headers } }); }
  replaceHeaders(headers = {}) { return this._with({ headers: { ...headers } }); }
  accept(value) { return this.withHeaders({ Accept: value }); }
  acceptJson() { return this.accept('application/json'); }
  contentType(value) { return this.withHeaders({ 'Content-Type': value }); }
  asJson() { return this._with({ bodyMode: 'json' }).contentType('application/json; charset=utf-8'); }
  asForm() { return this._with({ bodyMode: 'form' }).contentType('application/x-www-form-urlencoded; charset=utf-8'); }
  withToken(token, type = 'Bearer') { return this._with({ token, tokenType: type }); }
  withBasicAuth(username, password = '') { return this._with({ auth: { username, password } }); }
  withQueryParameters(params) { return this._with({ params: { ...(this.options.params || {}), ...(params || {}) } }); }
  timeout(value) { return this._with({ timeout: typeof value === 'object' ? value : { totalMs: value } }); }
  connectTimeout(value) { return this._with({ timeout: { ...(this.options.timeout || {}), connectMs: value } }); }
  headersTimeout(value) { return this._with({ timeout: { ...(this.options.timeout || {}), headersMs: value } }); }
  retry(maxAttempts = 3, delay = undefined, when = undefined) { return this._with({ retry: { maxAttempts, ...(delay === undefined ? {} : { baseDelayMs: delay }), ...(when ? { when } : {}) } }); }
  withCache(options = true) { return this._with({ cache: options }); }
  withoutCache() { return this._with({ cache: false }); }
  withoutRedirecting() { return this._with({ redirects: { enabled: false, max: 0 } }); }
  maxRedirects(max) { return this._with({ redirects: { ...(this.options.redirects || {}), max } }); }
  responseType(value) { return this._with({ responseType: value }); }
  sink(destination) { return this._with({ sink: destination }); }
  beforeSending(callback) { return this._with({ beforeSending: callback }); }
  withContext(context) { return this._with({ context: { ...(this.options.context || {}), ...(context || {}) } }); }
  withTenant(tenant) { return this._with({ tenant }); }
  withPriority(priority) { return this._with({ priority }); }
  idempotencyKey(value) { return this._with({ idempotencyKey: value }); }
  throw() { return this._with({ throwHttpErrors: true }); }
  dontThrow() { return this._with({ throwHttpErrors: false }); }
  onUploadProgress(callback) { return this._with({ onUploadProgress: callback }); }
  onDownloadProgress(callback) { return this._with({ onDownloadProgress: callback }); }
  via(transport) { return this._with({ transport }); }

  attach(name, source, filename = undefined, headers = {}) {
    const multipart = this.options.multipart instanceof MultipartBuilder ? this.options.multipart : new MultipartBuilder();
    multipart.file(name, source, { filename, contentType: headers['Content-Type'] || headers['content-type'] });
    return this._with({ multipart, bodyMode: 'multipart' });
  }
  field(name, value) {
    const multipart = this.options.multipart instanceof MultipartBuilder ? this.options.multipart : new MultipartBuilder();
    multipart.field(name, value);
    return this._with({ multipart, bodyMode: 'multipart' });
  }

  async send(method, url, data = undefined, options = {}) {
    const config = deepMerge(this.options, options, { method, url });
    if (data !== undefined) {
      if (config.bodyMode === 'form') config.form = data;
      else if (config.bodyMode === 'multipart') {
        config.multipart ||= new MultipartBuilder();
        for (const [key, value] of Object.entries(data || {})) config.multipart.field(key, value);
      } else if (config.bodyMode === 'json' || (data && typeof data === 'object' && !Buffer.isBuffer(data) && typeof data.pipe !== 'function')) config.json = data;
      else config.body = data;
    }
    return await this.client.request(config);
  }
  get(url, params = undefined, options = {}) { return this.send('GET', url, undefined, deepMerge(options, params ? { params } : {})); }
  head(url, params = undefined, options = {}) { return this.send('HEAD', url, undefined, deepMerge(options, params ? { params } : {})); }
  options(url, params = undefined, options = {}) { return this.send('OPTIONS', url, undefined, deepMerge(options, params ? { params } : {})); }
  post(url, data = undefined, options = {}) { return this.send('POST', url, data, options); }
  put(url, data = undefined, options = {}) { return this.send('PUT', url, data, options); }
  patch(url, data = undefined, options = {}) { return this.send('PATCH', url, data, options); }
  delete(url, data = undefined, options = {}) { return this.send('DELETE', url, data, options); }
  pool(requests, options = {}) { return this.client.pool(requests, options); }
}
