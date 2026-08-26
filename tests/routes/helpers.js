'use strict';

import { EventEmitter } from 'node:events';

export class FakeSocket extends EventEmitter {
  constructor(id = 'socket-1') {
    super();
    this.id = id;
    this.connected = true;
    this.data = Object.create(null);
    this.handshake = { headers: Object.create(null), query: Object.create(null), address: '127.0.0.1' };
    this.joinedRooms = [];
    this._any = new Set();
    this.outbound = [];
  }
  onAny(handler) { this._any.add(handler); return this; }
  offAny(handler) { this._any.delete(handler); return this; }
  receive(event, payload, ack) {
    for (const listener of this.listeners(event)) listener(payload, ack);
    for (const listener of this._any) listener(event, payload, ack);
  }
  emitOutbound(event, payload) { this.outbound.push({ event, payload }); return true; }
  join(room) { if (!this.joinedRooms.includes(room)) this.joinedRooms.push(room); return this; }
  leave(room) { this.joinedRooms = this.joinedRooms.filter((value) => value !== room); return this; }
  to(room) { return { emit: (event, payload) => { this.outbound.push({ room, event, payload }); return true; }, to: () => this.to(room) }; }
  disconnect(code = 1000, reason = 'closed') { this.connected = false; super.emit('disconnect', code, reason); return true; }
}

export class FakeNamespace extends EventEmitter {
  constructor(name) { super(); this.name = name; this.outbound = []; }
  connect(socket) { this.emit('connection', socket); return socket; }
  to(room) { return { emit: (event, payload) => { this.outbound.push({ room, event, payload }); return true; }, to: () => this.to(room) }; }
}

export class FakeWsRuntime {
  constructor() { this.namespaces = new Map(); }
  of(name = '/') { if (!this.namespaces.has(name)) this.namespaces.set(name, new FakeNamespace(name)); return this.namespaces.get(name); }
}

export class FakeTcpEventRuntime {
  constructor() { this._handlers = new Map(); }
  handle(event, handler, options = {}) { this._handlers.set(String(event), { handler, options }); return this; }
  async receive(event, socket, payload, ack = null, context = {}) {
    const entry = this._handlers.get(String(event));
    if (!entry) return false;
    return await entry.handler(socket, payload, ack, context);
  }
  to(room) { return { emit: () => true, room }; }
}

export class FakeNativeTcpRoute {
  constructor(method, path, handler) { this.method = method; this.path = path; this.handler = handler; this.metadata = null; }
  name(value) { this.routeName = value; return this; }
  where(name, value) { (this.constraints ||= new Map()).set(name, value); return this; }
  timeout(value) { this.timeoutMs = value; return this; }
  meta(value) { this.metadata = value; return this; }
}

export class FakeTcpRpcRuntime {
  constructor() { this.routes = []; this.router = { collection: { routes: this.routes }, lookup: (method, path) => ({ route: this.routes.find((route) => route.method === method && route.path === path) }) }; }
  route(method, path, handler) { const route = new FakeNativeTcpRoute(method, path, handler); this.routes.push(route); return route; }
  get(path, handler) { return this.route('GET', path, handler); }
  find(method, path) { return this.routes.find((route) => route.method === method && route.path === path); }
}

export class FakeTcpRpcResponse {
  constructor() { this.statusCode = 200; this.headers = Object.create(null); this.headersSent = false; this.body = undefined; }
  status(code) { this.statusCode = code; return this; }
  header(name, value) { this.headers[name] = value; return this; }
  json(value) { this.body = value; this.headersSent = true; return value; }
  async jsonAsync(value) { return this.json(value); }
  send(value) { return this.json(value); }
  binary(value) { return this.json(value); }
  stream(value) { return this.json(value); }
  sendFile(value) { return this.json(value); }
}

export class FakeUdpRuntime {
  constructor() { this.routes = new Map(); this.middlewares = []; }
  on(path, handler) { this.routes.set(String(path), handler); return this; }
  off(path) { this.routes.delete(String(path)); return this; }
  use(handler) { this.middlewares.push(handler); return this; }
  async receive(path, body, options = {}) {
    const request = {
      id: options.id ?? 1,
      path: String(path),
      body,
      rinfo: options.rinfo || { address: '127.0.0.1', port: 9000 },
      peer: options.peer || { validated: true },
      reliable: options.reliable ?? true,
    };
    const output = [];
    const response = {
      reply(data, reliable) { output.push({ type: 'reply', data, reliable }); return true; },
      send(target, data, reliable) { output.push({ type: 'send', path: target, data, reliable }); return true; },
    };
    const exact = this.routes.get(request.path);
    if (exact) await exact(body, response, request);
    else {
      let index = -1;
      const dispatch = async (position) => {
        if (position <= index) throw new Error('next called twice');
        index = position;
        const middleware = this.middlewares[position];
        if (middleware) return await middleware(request, response, () => dispatch(position + 1));
      };
      await dispatch(0);
    }
    return { request, output };
  }
}

export class TestContainer {
  constructor(seed = {}) { this.factories = new Map(); this.instances = new Map(Object.entries(seed)); this.aliases = new Map(); this.tags = new Map(); }
  singleton(key, factory) { this.factories.set(key, factory); return this; }
  bind(key, factory) { return this.singleton(key, factory); }
  instance(key, value) { this.instances.set(key, value); return this; }
  alias(target, alias) { this.aliases.set(alias, target); return this; }
  has(key) { return this.instances.has(key) || this.factories.has(key) || this.aliases.has(key); }
  tag(key, name) { const set = this.tags.get(name) || new Set(); set.add(key); this.tags.set(name, set); return this; }
  resolve(key) {
    const canonical = this.aliases.get(key) || key;
    if (this.instances.has(canonical)) return this.instances.get(canonical);
    if (!this.factories.has(canonical)) throw new Error(`Service not bound: ${canonical}`);
    const value = this.factories.get(canonical)(this);
    this.instances.set(canonical, value);
    return value;
  }
  tryResolve(key) { try { return this.resolve(key); } catch { return null; } }
  async runInMessageScope(_message, callback) { return await callback(); }
}

export function createTestApp(seed = {}) {
  const container = new TestContainer(seed);
  const app = {
    rootPath: process.cwd(),
    environment: 'test',
    container,
    singleton: (key, factory) => { container.singleton(key, () => factory(app)); return app; },
    bind: (key, factory) => { container.bind(key, () => factory(app)); return app; },
    instance: (key, value) => { container.instance(key, value); return app; },
    alias: (target, alias) => { container.alias(target, alias); return app; },
    has: (key) => container.has(key),
    resolve: (key) => container.resolve(key),
    tag: (key, name) => { container.tag(key, name); return app; },
  };
  container.instance('app', app);
  return app;
}
