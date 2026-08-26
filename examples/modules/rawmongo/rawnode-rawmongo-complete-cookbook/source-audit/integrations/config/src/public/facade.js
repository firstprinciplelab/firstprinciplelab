'use strict';

import Config from '../submodules/config/config.js';
import { createConfig, config, ConfigService } from '../submodules/core/index.js';
import { SchemaManager } from '../submodules/config/schema/index.js';
import PubSubService from '../submodules/services/pub-sub-service/index.js';
import HttpService from '../submodules/services/http-service/index.js';
import httpClient from '../submodules/services/http-client/index.js';
import pubsubBridge from '../plugins/pubsub-bridge/index.js';
import httpRemote from '../plugins/http-remote/index.js';
import httpWebhookSource from '../plugins/http-webhook-source/index.js';
import defaultPlugins from '../submodules/plugins/index.js';
import * as enterprise from '../enterprise/index.js';
import {
  createCallableFacade,
  describePublicSurface,
  comparePublicSurface,
  CONFIG_PUBLIC_METHODS,
  CONFIG_PUBLIC_PROPERTIES,
  V1_COMPATIBILITY_MANIFEST,
} from './surface.js';

// Additive constructor alias; the historical `HttpService` export remains the
// module object so existing `HttpService.HttpService` consumers do not change.
const HttpServiceClass = HttpService.HttpService;

const http = Object.freeze({
  get: httpClient.get,
  getJSON: httpClient.getJSON,
  getText: httpClient.getText,
  post: httpClient.post,
  postJSON: httpClient.postJSON,
  postForm: httpClient.postForm,
  put: httpClient.put,
  delete: httpClient.delete,
  batch: httpClient.batch,
  stream: httpClient.stream,
  isWorkerEnabled: httpClient.isWorkerEnabled,
  activeWorkers: httpClient.activeWorkers,
  setMaxWorkers: httpClient.setMaxWorkers,
  recommendMaxWorkers: httpClient.recommendMaxWorkers,
  getGlobalHTTPClient: httpClient.getGlobalHTTPClient,
});

const plugins = Object.freeze({ pubsubBridge, httpRemote, httpWebhookSource, ...defaultPlugins });

const defaultExport = Object.assign(function rawnodeConfig(namespace) {
  return config(namespace);
}, config, {
  config,
  createConfig,
  ConfigService,
  Config,
  SchemaManager,
  PubSubService,
  HttpService,
  HttpServiceClass,
  http,
  HTTPClient: httpClient.HTTPClient,
  getGlobalHTTPClient: httpClient.getGlobalHTTPClient,
  plugins,
  runtime: config.enterprise,
  enterprise: Object.freeze({ ...enterprise }),
});

export {
  config,
  createConfig,
  ConfigService,
  Config,
  SchemaManager,
  PubSubService,
  HttpService,
  HttpServiceClass,
  httpClient,
  pubsubBridge,
  httpRemote,
  httpWebhookSource,
  defaultPlugins,
  http,
  plugins,
  createCallableFacade,
  describePublicSurface,
  comparePublicSurface,
  CONFIG_PUBLIC_METHODS,
  CONFIG_PUBLIC_PROPERTIES,
  V1_COMPATIBILITY_MANIFEST,
};

export * from '../enterprise/index.js';
export default defaultExport;
