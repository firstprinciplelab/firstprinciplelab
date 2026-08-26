// src/rawnode-live/src/components/ActionPolicy.js
'use strict';

import { assertSafeActionName, toArray } from '../security/payload.js';

export class LiveActionError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'LiveActionError';
    this.code = options.code || 'LIVE_ACTION_ERROR';
    this.status = options.status || 403;
    this.details = options.details || null;
  }
}

export class LiveActionDefinition {
  constructor(options = {}) {
    this.exposed = options.exposed !== false;
    this.requiresAuth = !!options.auth;
    this.ability = options.ability || null;
    this.middlewares = toArray(options.middleware || options.middlewares).filter(Boolean);
    this.rate = options.rate || options.rateLimit || null;
    this.validator = options.validate || options.validator || null;
    this.handler = options.handler || null;
  }

  public() { this.exposed = true; return this; }
  private() { this.exposed = false; return this; }
  auth(enabled = true) { this.requiresAuth = enabled !== false; return this; }
  can(ability) { this.ability = ability; return this; }
  middleware(...items) { this.middlewares.push(...items.flat().filter(Boolean)); return this; }
  rateLimit(spec) { this.rate = spec; return this; }
  validate(validator) { this.validator = validator; return this; }
  do(handler) { this.handler = handler; return this; }
}

export function action(options = {}) {
  return new LiveActionDefinition(options);
}

function ownMethod(component, name) {
  let proto = Object.getPrototypeOf(component);
  while (proto && proto !== Object.prototype) {
    const desc = Object.getOwnPropertyDescriptor(proto, name);
    if (desc && typeof desc.value === 'function') return desc.value;
    proto = Object.getPrototypeOf(proto);
  }
  return null;
}

function normalizeDefinition(raw) {
  if (raw instanceof LiveActionDefinition) return raw;
  if (raw === true || raw == null) return new LiveActionDefinition({ exposed: true });
  if (raw === false) return new LiveActionDefinition({ exposed: false });
  if (typeof raw === 'function') return new LiveActionDefinition({ handler: raw, exposed: true });
  if (typeof raw === 'string') return new LiveActionDefinition({ exposed: true, middleware: raw });
  if (Array.isArray(raw)) return new LiveActionDefinition({ exposed: true, middleware: raw });
  if (raw && typeof raw === 'object') return new LiveActionDefinition(raw);
  return new LiveActionDefinition({ exposed: true });
}

export function allowedActionNames(ComponentClass) {
  const raw = ComponentClass?.actions;
  if (Array.isArray(raw)) return raw.map(String);
  if (raw && typeof raw === 'object') return Object.keys(raw);

  const proto = ComponentClass?.prototype;
  if (!proto) return [];
  return Object.getOwnPropertyNames(proto)
    .filter((name) => name !== 'constructor' && !name.startsWith('_'))
    .filter((name) => typeof proto[name] === 'function')
    .filter((name) => !['mount', 'hydrate', 'dehydrate', 'renderInner', 'renderRoot', 'applySync', 'getListeners', 'dispatchBrowserEvent', 'takeBrowserEvents'].includes(name));
}

export function resolveLiveAction(component, actionName, options = {}) {
  const name = assertSafeActionName(actionName);
  const C = component?.constructor || {};
  const strict = options.strict === true || C.explicitActions === true;
  const rawActions = C.actions;

  let definition = null;

  if (Array.isArray(rawActions)) {
    if (rawActions.map(String).includes(name)) definition = new LiveActionDefinition({ exposed: true });
  } else if (rawActions && typeof rawActions === 'object') {
    if (Object.prototype.hasOwnProperty.call(rawActions, name)) definition = normalizeDefinition(rawActions[name]);
  }

  const own = ownMethod(component, name);
  const ownProperty = typeof component[name] === 'function' ? component[name] : null;
  const handler = definition?.handler || own || ownProperty;

  if (!definition && !strict && handler) definition = new LiveActionDefinition({ exposed: true });

  if (!definition || definition.exposed === false) {
    throw new LiveActionError(`Action not exposed: ${name}`, { code: 'LIVE_ACTION_NOT_EXPOSED' });
  }

  if (typeof handler !== 'function') {
    throw new LiveActionError(`Unknown action: ${name}`, { code: 'LIVE_ACTION_UNKNOWN', status: 404 });
  }

  return { name, handler: handler.bind(component), definition };
}

export async function runActionMiddleware(component, definition, ctx) {
  for (const mw of definition.middlewares || []) {
    let fn = mw;
    if (typeof mw === 'string') {
      fn = component?.app?.resolve?.(mw) || component?.app?.resolve?.(`middleware.${mw}`);
    }
    if (!fn) continue;

    if (typeof fn === 'function') {
      const result = await fn(ctx);
      if (result === false) throw new LiveActionError('Action rejected by middleware', { code: 'LIVE_ACTION_MIDDLEWARE_REJECTED' });
      continue;
    }

    if (typeof fn.handle === 'function') {
      let nextCalled = false;
      const result = await fn.handle(ctx, () => { nextCalled = true; });
      if (result === false || (!nextCalled && result !== undefined)) throw new LiveActionError('Action rejected by middleware', { code: 'LIVE_ACTION_MIDDLEWARE_REJECTED' });
    }
  }
}

export async function validateActionParams(definition, params, ctx) {
  const validator = definition.validator;
  if (!validator) return;
  if (typeof validator === 'function') {
    const result = await validator(params, ctx);
    if (result === false) throw new LiveActionError('Action validation failed', { code: 'LIVE_ACTION_VALIDATION_FAILED', status: 422 });
    return result;
  }
  return null;
}
