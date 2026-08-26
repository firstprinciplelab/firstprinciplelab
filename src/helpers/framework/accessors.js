'use strict';

import { locateHelperRuntime } from '../core/HelperRuntimeLocator.js';

function runtimeFor(name) { return locateHelperRuntime({ helper: name }); }
function sync(name, args) { return runtimeFor(name).invoke(name, ...args); }
function asynchronous(name, args) { return runtimeFor(name).invokeAsync(name, ...args); }

/** Invoke any registered helper while preserving its declared sync/async contract. */
export function helper(name, ...args) {
  const runtime = runtimeFor(name);
  const definition = runtime.definition(name);
  return definition.async ? runtime.invokeAsync(name, ...args) : runtime.invoke(name, ...args);
}

/** Force asynchronous invocation for orchestration code. */
export async function helperAsync(name, ...args) {
  return await runtimeFor(name).invokeAsync(name, ...args);
}

/** Return a context-bound helper surface. */
export function usingHelpers(context, options = {}) {
  const runtime = options.runtime || runtimeFor('usingHelpers');
  return runtime.bind(context);
}

export function app(...args) { return sync('app', args); }
export function container(...args) { return sync('container', args); }
export function context(...args) { return sync('context', args); }
export function resolve(...args) { return sync('resolve', args); }
export function optionalResolve(...args) { return sync('optionalResolve', args); }
export function bound(...args) { return sync('bound', args); }
export function config(...args) { return sync('config', args); }
export function env(...args) { return sync('env', args); }
export function request(...args) { return sync('request', args); }
export function response(...args) { return sync('response', args); }
export function connection(...args) { return sync('connection', args); }
export function message(...args) { return sync('message', args); }
export function job(...args) { return sync('job', args); }
export function signal(...args) { return sync('signal', args); }
export function deadline(...args) { return sync('deadline', args); }
export function requestId(...args) { return sync('requestId', args); }
export function correlationId(...args) { return sync('correlationId', args); }
export function traceId(...args) { return sync('traceId', args); }
export function tenant(...args) { return sync('tenant', args); }
export function team(...args) { return sync('team', args); }
export function locale(...args) { return sync('locale', args); }
export function timezone(...args) { return sync('timezone', args); }
export function principal(...args) { return sync('principal', args); }
export function user(...args) { return sync('user', args); }
export function auth(...args) { return sync('auth', args); }
export function access(...args) { return sync('access', args); }
export async function can(...args) { return await asynchronous('can', args); }
export async function cannot(...args) { return await asynchronous('cannot', args); }
export function logger(...args) { return sync('logger', args); }
export function router(...args) { return sync('router', args); }
export function route(...args) { return sync('route', args); }
export function url(...args) { return sync('url', args); }
export function assetUrl(...args) { return sync('assetUrl', args); }
export function session(...args) { return sync('session', args); }
export async function csrfToken(...args) { return await asynchronous('csrfToken', args); }
export function cache(...args) { return sync('cache', args); }
export async function remember(...args) { return await asynchronous('remember', args); }
export function db(...args) { return sync('db', args); }
export const database = db;
export function mongo(...args) { return sync('mongo', args); }
export function redis(...args) { return sync('redis', args); }
export function storage(...args) { return sync('storage', args); }
export function disk(...args) { return sync('disk', args); }
export function viewEngine(...args) { return sync('viewEngine', args); }
export async function view(...args) { return await asynchronous('view', args); }
export function events(...args) { return sync('events', args); }
export async function dispatch(...args) { return await asynchronous('dispatch', args); }
export function security(...args) { return sync('security', args); }

export default Object.freeze({
  helper,
  helperAsync,
  usingHelpers,
  app,
  container,
  context,
  resolve,
  optionalResolve,
  bound,
  config,
  env,
  request,
  response,
  connection,
  message,
  job,
  signal,
  deadline,
  requestId,
  correlationId,
  traceId,
  tenant,
  team,
  locale,
  timezone,
  principal,
  user,
  auth,
  access,
  can,
  cannot,
  logger,
  router,
  route,
  url,
  assetUrl,
  session,
  csrfToken,
  cache,
  remember,
  db,
  database,
  mongo,
  redis,
  storage,
  disk,
  viewEngine,
  view,
  events,
  dispatch,
  security,
});
