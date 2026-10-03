'use strict';

import { App } from './app.js';
import { Router, RouteLayer } from './router/index.js';
import mime from './mime/index.js';
import { json } from './body/json.js';
import { urlencoded } from './body/urlencoded.js';
import { text } from './body/text.js';
import { raw } from './body/raw.js';
import { ndjson } from './body/ndjson.js';
import { multipart, parseMultipart, MultipartParser } from './body/multipart.js';
import { BodyReader, readBody } from './body/read-body.js';
import { serveStatic } from './static/index.js';
import { compress, parseAcceptEncoding, pickEncoding, negotiateContentEncoding } from './compress/index.js';
import { FileResponder, FileMetadataCache, sendFile, contentDisposition, formatContentDisposition } from './files/FileResponder.js';
import * as errors from './errors/index.js';
import * as security from './security/index.js';
import { createHttp1Server } from './server/http1.js';
import { createHttp2Server } from './server/http2.js';
import { SignalManager, manageSignals } from './server/SignalManager.js';
import { createNodeHandler, prepareNodeRequestResponse } from './adapters/node.js';
import { createFetchHandler, createServerlessHandler, dispatchFetch } from './adapters/fetch.js';
import { attachAdapterLifecycle } from './adapters/lifecycle.js';
import { RequestContextManager, RequestContextStorage, createRequestContextManager, createRequestContextStorage, parseTraceParent } from './context/RequestContext.js';
import { RawRequest } from './http/request.js';
import { RawResponse, SseWriter } from './http/response.js';
import { HttpMetrics } from './observability/HttpMetrics.js';
import { Diagnostics } from './observability/Diagnostics.js';
import { accessLog } from './observability/access-log.js';
import { HookRegistry, HTTP_HOOK_PHASES } from './hooks/HookRegistry.js';
import { PluginRegistry } from './hooks/PluginRegistry.js';
import { JsonWorkerPool, getSharedJsonWorkerPool, closeSharedJsonWorkerPool } from './workers/JsonWorkerPool.js';
import { JsonParsePool, parseJsonAsync, closeJsonParsePool } from './body/JsonParsePool.js';
import { EventLoopMonitor } from './observability/EventLoopMonitor.js';
import {
  createApplicationSettings,
  profileDefaults,
  normalizeProfile,
  legacySettingsFromConfiguration,
} from './foundation/ApplicationSettings.js';

export function createApp(options = {}) {
  return new App(options);
}

export default function rawnodeHttp(options = {}) {
  return createApp(options);
}

rawnodeHttp.createApp = createApp;
rawnodeHttp.Router = Router;
rawnodeHttp.mime = mime;
rawnodeHttp.json = json;
rawnodeHttp.urlencoded = urlencoded;
rawnodeHttp.text = text;
rawnodeHttp.raw = raw;
rawnodeHttp.ndjson = ndjson;
rawnodeHttp.multipart = multipart;
rawnodeHttp.static = serveStatic;
rawnodeHttp.compress = compress;
rawnodeHttp.parseAcceptEncoding = parseAcceptEncoding;
rawnodeHttp.pickEncoding = pickEncoding;
rawnodeHttp.negotiateContentEncoding = negotiateContentEncoding;
rawnodeHttp.security = security;
rawnodeHttp.errors = errors;
rawnodeHttp.FileResponder = FileResponder;
rawnodeHttp.BodyReader = BodyReader;
rawnodeHttp.Request = RawRequest;
rawnodeHttp.Response = RawResponse;
rawnodeHttp.createServer = createHttp1Server;
rawnodeHttp.createHttp2Server = createHttp2Server;
rawnodeHttp.accessLog = accessLog;
rawnodeHttp.createNodeHandler = createNodeHandler;
rawnodeHttp.createFetchHandler = createFetchHandler;
rawnodeHttp.createServerlessHandler = createServerlessHandler;
rawnodeHttp.attachAdapterLifecycle = attachAdapterLifecycle;
rawnodeHttp.manageSignals = manageSignals;

export {
  App,
  Router,
  RouteLayer,
  RawRequest,
  RawResponse,
  SseWriter,
  mime,
  json,
  urlencoded,
  text,
  raw,
  ndjson,
  multipart,
  parseMultipart,
  MultipartParser,
  BodyReader,
  readBody,
  serveStatic,
  compress,
  parseAcceptEncoding,
  pickEncoding,
  negotiateContentEncoding,
  FileResponder,
  FileMetadataCache,
  sendFile,
  contentDisposition,
  formatContentDisposition,
  createHttp1Server,
  createHttp2Server,
  SignalManager,
  manageSignals,
  createNodeHandler,
  prepareNodeRequestResponse,
  createFetchHandler,
  createServerlessHandler,
  dispatchFetch,
  attachAdapterLifecycle,
  RequestContextManager,
  RequestContextStorage,
  createRequestContextManager,
  createRequestContextStorage,
  parseTraceParent,
  HttpMetrics,
  Diagnostics,
  accessLog,
  HookRegistry,
  HTTP_HOOK_PHASES,
  PluginRegistry,
  JsonWorkerPool,
  getSharedJsonWorkerPool,
  closeSharedJsonWorkerPool,
  JsonParsePool,
  parseJsonAsync,
  closeJsonParsePool,
  EventLoopMonitor,
  createApplicationSettings,
  profileDefaults,
  normalizeProfile,
  legacySettingsFromConfiguration,
  security,
  errors,
};
export * from './errors/index.js';
export * from './security/index.js';
