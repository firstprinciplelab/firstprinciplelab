'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaRequest } from './SdspaRequest.js';
import {
  appendSdspaVary,
  encodeSdspaManifest,
  injectInitialSdspaDocument,
  sendSdspaResponse,
  serializeSdspaManifest,
  setSdspaHeaders,
  toSdspaJson,
  toSdspaPayload,
} from './SdspaResponse.js';

export class SdspaProtocol {
  constructor(options = {}) {
    this.configuration = options.configuration instanceof SdspaConfiguration
      ? options.configuration
      : SdspaConfiguration.from(options.configuration || options);
  }
  request(req) { return new SdspaRequest(req, { ...this.configuration.value.protocol, allowedMethods: this.configuration.value.middlewareLayer.allowedMethods }); }
  headers(res, page, options = {}) { return setSdspaHeaders(res, page, { ...options, maxHeaderBytes: this.configuration.value.protocol.maxHeaderBytes }); }
  payload(html, page, options = {}) { return toSdspaPayload(html, page, { ...options, maxManifestBytes: this.configuration.value.protocol.maxManifestBytes }); }
  json(html, page, options = {}) { return toSdspaJson(html, page, { ...options, maxManifestBytes: this.configuration.value.protocol.maxManifestBytes }); }
  initial(html, page, options = {}) {
    return injectInitialSdspaDocument(html, page, {
      ...options,
      maxManifestBytes: this.configuration.value.protocol.maxManifestBytes,
      clientPath: this.configuration.value.client.scriptPath,
      config: this.configuration.toJSON(),
    });
  }
  send(res, html, page, request, options = {}) {
    return sendSdspaResponse(res, html, page, request, {
      ...options,
      json: options.json ?? this.configuration.value.protocol.navigationResponse === 'json',
      maxManifestBytes: this.configuration.value.protocol.maxManifestBytes,
      maxHeaderBytes: this.configuration.value.protocol.maxHeaderBytes,
    });
  }
  manifest(page, options = {}) { return encodeSdspaManifest(page, { ...options, maxManifestBytes: this.configuration.value.protocol.maxManifestBytes }); }
  vary(res) { return appendSdspaVary(res); }
}

export default SdspaProtocol;


export {
  appendSdspaVary,
  encodeSdspaManifest,
  injectInitialSdspaDocument,
  sendSdspaResponse,
  serializeSdspaManifest,
  setSdspaHeaders,
  toSdspaJson,
  toSdspaPayload,
} from './SdspaResponse.js';
export {
  SdspaRequest,
  detectSdspaRequest,
  getQueryValue,
  getRequestHeader,
  isSdspaRequest,
  truthy,
} from './SdspaRequest.js';
export * from './compatibility.js';
