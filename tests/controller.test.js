'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import Controller, {
  ControllerResult,
  ValidationException,
  NotFoundException,
} from '../app/Http/Controllers/Controller.js';
import { Router } from '../src/http/Router.js';

function createApp(services = {}) {
  const map = new Map(Object.entries(services));
  const app = {
    container: {
      has(key) { return map.has(key); },
    },
    resolve(key) {
      if (!map.has(key)) throw new Error(`Missing service: ${key}`);
      return map.get(key);
    },
  };
  return app;
}

function createResponse() {
  const raw = new EventEmitter();
  raw.statusCode = 200;
  raw.headers = Object.create(null);
  raw.headersSent = false;
  raw.writableEnded = false;
  raw.writableFinished = false;
  raw.destroyed = false;
  raw.closed = false;
  raw.setHeader = (key, value) => { raw.headers[String(key).toLowerCase()] = value; };
  raw.getHeader = (key) => raw.headers[String(key).toLowerCase()];

  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });

  const res = {
    raw,
    headersSent: false,
    body: undefined,
    statusCode: 200,
    done,
    _beginAsync() { return () => {}; },
    isWritable() { return !raw.writableEnded && !raw.destroyed; },
    status(code) { this.statusCode = code; raw.statusCode = code; return this; },
    header(key, value) { raw.setHeader(key, value); return this; },
    set(headers) { for (const [key, value] of Object.entries(headers)) raw.setHeader(key, value); return this; },
    location(url) { return this.header('Location', url); },
    etag(value) { return this.header('ETag', value); },
    cacheControl(value) { return this.header('Cache-Control', typeof value === 'string' ? value : JSON.stringify(value)); },
    send(value) {
      this.body = value;
      return this.end(value);
    },
    json(value) {
      this.header('Content-Type', 'application/json');
      this.body = value;
      return this.end(JSON.stringify(value));
    },
    end(value = '') {
      if (raw.writableEnded) return this;
      if (this.body === undefined) this.body = value;
      this.headersSent = true;
      raw.headersSent = true;
      raw.writableEnded = true;
      raw.writableFinished = true;
      raw.emit('finish');
      resolveDone(this);
      return this;
    },
  };

  raw.end = (value) => res.end(value);
  return res;
}

function createRequest(app, overrides = {}) {
  return {
    app,
    method: 'GET',
    url: '/',
    headers: Object.create(null),
    params: Object.create(null),
    query: Object.create(null),
    body: Object.create(null),
    input(key, fallback = null) {
      return this.params[key] ?? this.query[key] ?? this.body[key] ?? fallback;
    },
    all() { return { ...this.query, ...this.body, ...this.params }; },
    header(key, fallback = null) { return this.headers[String(key).toLowerCase()] ?? fallback; },
    wantsJson() { return String(this.headers.accept || '').includes('json'); },
    throwIfAborted() {
      if (this.aborted) throw Object.assign(new Error('aborted'), { code: 'HTTP_CLIENT_ABORTED' });
    },
    ...overrides,
  };
}

test('Router invokes enterprise __callAction(), controller middleware, and result normalization', async () => {
  const router = new Router();
  const app = createApp({ router, config: { get: () => 0 } });

  class UsersController extends Controller {
    constructor() {
      super();
      this.middleware((req, _res, next) => {
        req.middlewareRan = true;
        return next();
      });
    }

    async index(req) {
      assert.equal(this.app, app);
      return this.jsonResult({ ok: true, middlewareRan: req.middlewareRan });
    }
  }

  router.get('/users', [UsersController, 'index']);
  const match = router.match('GET', '/users');
  assert.ok(match?.handler);

  const req = createRequest(app, { method: 'GET', url: '/users', params: match.params || {} });
  const res = createResponse();
  router.runRoute(match.handler, req, res, (error) => { throw error; });
  await res.done;

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true, middlewareRan: true });
});

test('parameterized controller middleware uses Router middleware resolution', async () => {
  const router = new Router();
  const app = createApp({ router, config: { get: () => 0 } });

  const throttle = {
    withParameters(limit, window) {
      return (req, _res, next) => {
        req.limit = limit;
        req.window = window;
        return next();
      };
    },
  };
  router.middlewareMap.throttle = throttle;

  class ReportsController extends Controller {
    constructor() {
      super();
      this.middleware('throttle:10,1m', { only: 'index' });
    }
    index(req) { return { limit: req.limit, window: req.window }; }
  }

  router.get('/reports', [ReportsController, 'index']);
  const match = router.match('GET', '/reports');
  const req = createRequest(app, { method: 'GET', url: '/reports', params: match.params || {} });
  const res = createResponse();
  router.runRoute(match.handler, req, res, (error) => { throw error; });
  await res.done;

  assert.deepEqual(res.body, { limit: '10', window: '1m' });
});

test('validation throws framework-native ValidationException and never flashes secrets', () => {
  const flashes = new Map();
  const app = createApp({ config: { get: () => 0 } });
  const controller = new Controller(app);
  const req = createRequest(app, {
    body: { email: '', password: 'secret-value', displayName: 'Ericson' },
    session: {
      flash(key, value) { flashes.set(key, value); },
    },
  });

  assert.throws(
    () => controller.validated(req, { email: 'required' }),
    (error) => error instanceof ValidationException && error.status === 422,
  );

  assert.ok(flashes.get('errors').email);
  assert.equal(flashes.get('old').displayName, 'Ericson');
  assert.equal('password' in flashes.get('old'), false);
});

test('bindModel uses safe route binding candidates and throws NotFoundException', async () => {
  const app = createApp({ config: { get: () => 0 } });
  const controller = new Controller(app);

  class User {
    static async findById(id) {
      return id === '42' ? { id, name: 'Ada' } : null;
    }
  }

  const foundReq = createRequest(app, { params: { id: '42' } });
  const user = await controller.bindModel(foundReq, 'id', User, { as: 'user', assign: false });
  assert.deepEqual(user, { id: '42', name: 'Ada' });
  assert.equal(foundReq.models.user, user);

  const missingReq = createRequest(app, { params: { id: '404' } });
  await assert.rejects(
    controller.bindModel(missingReq, 'id', User),
    (error) => error instanceof NotFoundException && error.status === 404,
  );
});

test('safe redirects reject foreign origins and conditional responses emit 304', () => {
  const app = createApp({ config: { get: () => 0 } });
  const controller = new Controller(app);

  const req = createRequest(app, {
    protocol: 'http',
    hostname: 'localhost:3000',
    headers: {
      host: 'localhost:3000',
      referer: 'https://evil.example/phish',
    },
  });
  const redirectRes = createResponse();
  controller.back(req, redirectRes, 302, '/dashboard');
  assert.equal(redirectRes.raw.getHeader('location'), '/dashboard');

  const body = { stable: true };
  const etag = controller.etag(body);
  const conditionalReq = createRequest(app, { headers: { 'if-none-match': etag } });
  const conditionalRes = createResponse();
  controller.conditional(conditionalReq, conditionalRes, body);
  assert.equal(conditionalRes.statusCode, 304);
});



test('async boot runs once before action compilation and may register middleware', async () => {
  const router = new Router();
  const app = createApp({ router, config: { get: () => 0 } });
  let boots = 0;

  class BootedController extends Controller {
    async boot() {
      boots++;
      await Promise.resolve();
      this.middleware((req, _res, next) => {
        req.bootMiddleware = true;
        return next();
      });
    }

    index(req) {
      return { bootMiddleware: req.bootMiddleware };
    }
  }

  router.get('/booted', [BootedController, 'index']);
  const match = router.match('GET', '/booted');

  for (let i = 0; i < 2; i++) {
    const req = createRequest(app, { method: 'GET', url: '/booted', params: match.params || {} });
    const res = createResponse();
    router.runRoute(match.handler, req, res, (error) => { throw error; });
    await res.done;
    assert.deepEqual(res.body, { bootMiddleware: true });
  }

  assert.equal(boots, 1);
});

test('onActionError can recover with a structured result', async () => {
  const router = new Router();
  const app = createApp({ router, config: { get: () => 0 } });

  class RecoveryController extends Controller {
    index() {
      throw new Error('recoverable');
    }

    async onActionError(error) {
      return this.jsonResult({ recovered: error.message }, 409);
    }
  }

  router.get('/recovery', [RecoveryController, 'index']);
  const match = router.match('GET', '/recovery');
  const req = createRequest(app, { method: 'GET', url: '/recovery', params: match.params || {} });
  const res = createResponse();
  router.runRoute(match.handler, req, res, (error) => { throw error; });
  await res.done;

  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, { recovered: 'recoverable' });
});
test('ControllerResult descriptors are immutable and identifiable', () => {
  const result = new ControllerResult('json', { ok: true }, { status: 201 });
  assert.equal(ControllerResult.is(result), true);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.options), true);
});