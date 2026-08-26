'use strict';

import { EventEmitter } from 'node:events';
import { FRAME_TYPE } from '../../utils/Framer.js';
import { FrameParser } from '../../utils/FrameParser.js';
import { WriteQueue } from '../../utils/WriteQueue.js';
import { parseJsonBuffer } from '../../utils/JsonParse.js';
import { IngressController } from '../../flow/IngressController.js';
import { MemoryBudget } from '../../flow/MemoryBudget.js';
import { MiddlewarePipeline } from '../../runtime/MiddlewarePipeline.js';
import { tcpAsyncContext } from '../../runtime/AsyncContext.js';
import { MetricsRegistry } from '../../observability/MetricsRegistry.js';
import { TcpTimeoutError } from '../../errors/TcpError.js';
import RadixRouter from './Router.js';
import Request from './Request.js';
import Response from './Response.js';

export { Request, Response, RadixRouter };
export { Route } from './Route.js';
export { RouteCollection } from './RouteCollection.js';

export default class ExpressSkin extends EventEmitter {
  constructor(options = {}) {
    super();
    const flow = options.flow || {}; const protocol = options.protocol || {}; const observability = options.observability || {};
    this.options = {
      maxFrameSize: options.maxFrameSize ?? flow.maxFrameSize ?? 8 * 1024 * 1024,
      maxQueueBytesPerSocket: options.maxQueueBytesPerSocket ?? flow.maxQueueBytesPerSocket ?? 16 * 1024 * 1024,
      maxQueueItemsPerSocket: options.maxQueueItemsPerSocket ?? flow.maxQueueItemsPerSocket ?? 10_000,
      maxSocketWritableBytes: options.maxSocketWritableBytes ?? flow.maxSocketWritableBytes ?? 64 * 1024 * 1024,
      maxIngressBytesPerSocket: options.maxIngressBytesPerSocket ?? flow.maxIngressBytesPerSocket ?? 32 * 1024 * 1024,
      maxIngressFramesPerSocket: options.maxIngressFramesPerSocket ?? flow.maxIngressFramesPerSocket ?? 10_000,
      ingressHighWaterBytes: options.ingressHighWaterBytes ?? flow.ingressHighWaterBytes ?? 16 * 1024 * 1024,
      ingressLowWaterBytes: options.ingressLowWaterBytes ?? flow.ingressLowWaterBytes ?? 8 * 1024 * 1024,
      maxGlobalBufferedBytes: options.maxGlobalBufferedBytes ?? flow.maxGlobalBufferedBytes ?? 0,
      overflow: options.overflow || flow.overflow || 'disconnect',
      requestTimeoutMs: options.requestTimeoutMs ?? protocol.messageTimeoutMs ?? 30_000,
      unrefTimers: options.unrefTimers === true,
      exposeFilePath: options.exposeFilePath === true,
      jsonWorker: { enabled: !!options.jsonWorker?.enabled, asyncThresholdBytes: options.jsonWorker?.asyncThresholdBytes ?? 64 * 1024, poolSize: options.jsonWorker?.poolSize ?? 2, maxPending: options.jsonWorker?.maxPending ?? 2000, maxPendingBytes: options.jsonWorker?.maxPendingBytes ?? 64 * 1024 * 1024, timeoutMs: options.jsonWorker?.timeoutMs ?? 30_000, unref: options.jsonWorker?.unref !== false },
      observability: { enabled: !!observability.enabled, metricsPrefix: observability.metricsPrefix || 'rawnode_tcp_rpc_', maxLabelsPerMetric: observability.maxLabelsPerMetric || 1024, maxLabelLength: observability.maxLabelLength || 128 },
    };
    this.router = new RadixRouter(options.router);
    this.globalMiddleware = [];
    this.middlewareAliases = new Map(Object.entries(options.middlewareAliases || {}));
    this.middlewarePipeline = new MiddlewarePipeline({ container: options.container, aliases: options.middlewareAliases });
    this.container = options.container || null; this.app = options.app || null;
    this._parsers = new WeakMap(); this._writers = new WeakMap(); this._ingress = new WeakMap(); this._contexts = new WeakMap(); this._sockets = new Set(); this._activeRequests = new Set();
    this._server = null; this._draining = false; this._closed = false; this._groupStack = [];
    this.memoryBudget = new MemoryBudget({ name: 'tcp-express-skin', maxBytes: this.options.maxGlobalBufferedBytes });
    this.metrics = this.options.observability.enabled ? new MetricsRegistry({ prefix: this.options.observability.metricsPrefix, maxLabelsPerMetric: this.options.observability.maxLabelsPerMetric, maxLabelLength: this.options.observability.maxLabelLength }) : null;
    for (const verb of ['get', 'post', 'put', 'delete', 'patch', 'head', 'options']) this[verb] = (path, ...handlers) => this.route(verb.toUpperCase(), path, ...handlers);
  }

  attachServerResources(resources = {}) { this._server = resources.server || this._server; if (resources.memoryBudget) this.memoryBudget = resources.memoryBudget; return this; }
  alias(name, middleware) { this.middlewareAliases.set(String(name), middleware); this.middlewarePipeline.alias(name, middleware); return this; }
  use(pathOrMiddleware, ...middleware) { if (typeof pathOrMiddleware === 'string' && middleware.length) this.globalMiddleware.push({ prefix: normalizePath(pathOrMiddleware), middleware: middleware.flat() }); else this.globalMiddleware.push({ prefix: '/', middleware: [pathOrMiddleware, ...middleware].flat() }); return this; }
  route(method, path, ...handlers) {
    const group = this._currentGroup(); const fullPath = joinPath(group.prefix, path); const route = this.router.insert(method, fullPath, ...handlers);
    if (group.middleware.length) route.middleware(...group.middleware); if (group.namePrefix) route._groupNamePrefix = group.namePrefix;
    const originalName = route.name.bind(route); route.name = (value) => originalName(`${group.namePrefix || ''}${value}`);
    return route;
  }
  any(path, ...handlers) { const group = this._currentGroup(); const route = this.router.any(joinPath(group.prefix, path), ...handlers); if (group.middleware.length) route.middleware(...group.middleware); const originalName = route.name.bind(route); route.name = (value) => originalName(`${group.namePrefix || ''}${value}`); return route; }
  group(options = {}, callback) { const group = { prefix: options.prefix || '', middleware: (options.middleware || []).flat(), namePrefix: options.name || options.namePrefix || '' }; this._groupStack.push(group); try { callback(this); } finally { this._groupStack.pop(); } return this; }
  prefix(prefix, callback) { return this.group({ prefix }, callback); }
  _currentGroup() { const aggregate = { prefix: '', middleware: [], namePrefix: '' }; for (const group of this._groupStack) { aggregate.prefix = joinPath(aggregate.prefix, group.prefix); aggregate.middleware.push(...group.middleware); aggregate.namePrefix += group.namePrefix; } return aggregate; }
  onNotFound(handler) { this._notFound = handler; return this; }
  onError(handler) { this._errorHandler = handler; return this; }
  compile() { this.router.compile(); return this; }
  routes() { return this.router.list(); }
  url(name, params) { return this.router.url(name, params); }

  onConnection(socket, server, context) {
    if (this._draining || this._closed) throw new Error('TCP_EXPRESS_DRAINING');
    this._server = server || this._server; this._contexts.set(socket, context || null); this._sockets.add(socket);
    const writer = new WriteQueue(socket, { maxQueueBytes: this.options.maxQueueBytesPerSocket, maxQueueItems: this.options.maxQueueItemsPerSocket, maxSocketWritableBytes: this.options.maxSocketWritableBytes, overflow: this.options.overflow, memoryBudget: this.memoryBudget }); this._writers.set(socket, writer);
    const ingress = new IngressController(socket, { maxFrames: this.options.maxIngressFramesPerSocket, maxBytes: this.options.maxIngressBytesPerSocket, highWaterBytes: this.options.ingressHighWaterBytes, lowWaterBytes: this.options.ingressLowWaterBytes, overflow: this.options.overflow, memoryBudget: this.memoryBudget }); this._ingress.set(socket, ingress);
    ingress.on('overflow', (error) => this.emit('capacityError', error, socket));
    const parser = new FrameParser({ mode: 'v2', maxFrameSize: this.options.maxFrameSize, onFrame: (payload, type, meta) => ingress.enqueue(payload, type, (body, frameType) => this._handlePacket(socket, body, frameType), { ...meta, connectionId: context?.id }) }); this._parsers.set(socket, parser);
    this.metrics?.inc('connections_total'); this.metrics?.addGauge('connections_active', 1); this.emit('connection', socket, context);
  }
  onDisconnect(socket) { this._ingress.get(socket)?.close(); this._writers.get(socket)?.close(); this._parsers.delete(socket); this._writers.delete(socket); this._ingress.delete(socket); this._contexts.delete(socket); this._sockets.delete(socket); this.metrics?.inc('disconnects_total'); this.metrics?.addGauge('connections_active', -1); this.emit('disconnect', socket); }
  onData(socket, chunk) { this.metrics?.inc('bytes_in_total', chunk.length); return this._parsers.get(socket)?.push(chunk); }

  async _handlePacket(socket, payload, type) {
    this.metrics?.inc('frames_in_total');
    if (type !== FRAME_TYPE.JSON) { await emitAsync(this, 'frame', socket, type, payload); return; }
    let data;
    try { data = await parseJsonBuffer(payload, { worker: this.options.jsonWorker, signal: this._contexts.get(socket)?.signal }); }
    catch { socket.destroy(); return; }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { socket.destroy(); return; }
    const method = String(data.method || 'GET').toUpperCase(); const path = normalizePath(data.path || '/'); const match = this.router.lookup(method, path);
    const controller = new AbortController(); const connection = this._contexts.get(socket); if (connection?.signal) connection.signal.addEventListener('abort', () => controller.abort(connection.signal.reason), { once: true });
    const req = new Request(socket, data, match?.params || {}, { connection, signal: controller.signal, app: this.app, container: connection?.scope || this.container });
    const writer = this._writers.get(socket);
    const res = new Response(socket, writer, req.id, { signal: controller.signal, metrics: this.metrics, exposeFilePath: this.options.exposeFilePath, trackBytes: (bytes) => this._trackBytes(socket, bytes) });
    const route = match?.route || null; const timeoutMs = route?.timeoutMs || this.options.requestTimeoutMs;
    const operation = tcpAsyncContext.run({ connection, message: { type: 'rpc', req, route } }, () => this._dispatch(req, res, route));
    this._activeRequests.add(operation);
    let timer = null;
    if (timeoutMs > 0) { timer = setTimeout(() => { controller.abort(new TcpTimeoutError('TCP RPC request timed out', { code: 'TCP_RPC_TIMEOUT', route: route?.routeName || route?.path, connectionId: connection?.id })); if (!res.headersSent) res.status(504).json({ error: 'Gateway Timeout' }); }, timeoutMs); if (this.options.unrefTimers) timer.unref?.(); }
    try { await operation; this.metrics?.inc('requests_completed_total'); }
    catch (error) { this.metrics?.inc('requests_failed_total'); await this._handleError(error, req, res); }
    finally { if (timer) clearTimeout(timer); this._activeRequests.delete(operation); }
  }

  async _dispatch(req, res, route) {
    if (!route) {
      if (this._notFound) await invokeHandler(this._notFound, req, res, this.container);
      if (!res.headersSent) res.status(404).json({ error: 'Not Found' });
      return;
    }
    this.metrics?.inc('requests_total'); this.metrics?.countBy('requests_by_route', route.routeName || `${route.method} ${route.path}`);
    const global = this.globalMiddleware.filter((entry) => req.path === entry.prefix || req.path.startsWith(entry.prefix === '/' ? '/' : `${entry.prefix}/`)).flatMap((entry) => entry.middleware);
    const routeHandlers = route.handlers.slice(); const destination = routeHandlers.pop(); const middleware = [...global, ...route.middlewares, ...routeHandlers];
    const context = { req, res, route, socket: req.socket, signal: req.signal, timeoutMs: route.timeoutMs || this.options.requestTimeoutMs, container: req.container || this.container };
    await this.middlewarePipeline.run(middleware, context, () => invokeHandler(destination, req, res, context.container));
    if (!res.headersSent) res.status(204).json(null);
  }
  async _handleError(error, req, res) { this.emit('handlerError', error, req, res); if (this._errorHandler) { try { await this._errorHandler(error, req, res); } catch {} } if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error' }); }
  _trackBytes(socket, bytes) { if (this._server?._trackBytesOut) this._server._trackBytesOut(socket, bytes); else { const context = this._contexts.get(socket); if (context) { context.bytesOut += bytes; context.lastActiveAt = Date.now(); } } }
  beginDrain() { this._draining = true; this.emit('draining'); }
  async waitForIdle() { await Promise.allSettled([...Array.from(this._sockets, (socket) => this._ingress.get(socket)?.waitForIdle()), ...Array.from(this._sockets, (socket) => this._writers.get(socket)?.waitForIdle()), ...this._activeRequests]); }
  pressure() { const writers = Array.from(this._sockets, (socket) => this._writers.get(socket)); const ingress = Array.from(this._sockets, (socket) => this._ingress.get(socket)); const queuedBytes = writers.reduce((sum, writer) => sum + (writer?.bufferedBytes || 0), 0) + ingress.reduce((sum, value) => sum + (value?.queuedBytes || 0), 0); return { connections: this._sockets.size, activeRequests: this._activeRequests.size, queuedBytes, memoryBudget: this.memoryBudget.snapshot(), saturated: this.memoryBudget.maxBytes > 0 && this.memoryBudget.usedBytes >= this.memoryBudget.maxBytes }; }
  health() { const pressure = this.pressure(); return { ok: !this._closed && !pressure.saturated, draining: this._draining, pressure }; }
  metricsSnapshot() { return this.metrics?.snapshot() || null; }
  async close() { if (this._closed) return; this._closed = true; this._draining = true; await this.waitForIdle(); for (const socket of this._sockets) { this._ingress.get(socket)?.close(); this._writers.get(socket)?.close(); } this._sockets.clear(); }
  async [Symbol.asyncDispose]() { await this.close(); }
}

async function invokeHandler(handler, req, res, container) {
  let target = handler;
  if (typeof target === 'string') target = container?.resolve?.(target) ?? container?.get?.(target);
  if (typeof target === 'function' && target.prototype?.handle) target = container?.resolve?.(target) || new target();
  if (typeof target?.handle === 'function') return target.handle(req, res);
  if (typeof target === 'function') return target(req, res);
  throw new TypeError('TCP route handler is not callable');
}
async function emitAsync(emitter, event, ...args) { for (const listener of emitter.rawListeners(event)) await listener.apply(emitter, args); }
function normalizePath(value) { const path = `/${String(value || '/').split('?')[0].replace(/^\/+|\/+$/g, '')}`; return path === '//' ? '/' : path; }
function joinPath(left, right) { const parts = [left, right].map((value) => String(value || '').replace(/^\/+|\/+$/g, '')).filter(Boolean); return parts.length ? `/${parts.join('/')}` : '/'; }
