'use strict';

const DEFAULT_ALIASES = Object.freeze({
  app: ['app', 'application'],
  database: ['database', 'db', 'rawmongo', 'mongo'],
  hash: ['hash', 'hasher'],
  session: ['session', 'sessions'],
  auth: ['auth', 'authentication'],
  access: ['access', 'authorization', 'acl'],
  security: ['security'],
  events: ['events', 'eventBus', 'dispatcher'],
  logger: ['logger', 'log'],
});

function isObject(value) {
  return value != null && (typeof value === 'object' || typeof value === 'function');
}

async function callSafely(target, method, argument) {
  if (!target || typeof target[method] !== 'function') return undefined;

  try {
    return await target[method](argument);
  } catch {
    return undefined;
  }
}

async function resolveDirect(source, alias) {
  if (!source) return undefined;
  const value = source[alias];

  if (typeof value === 'function') {
    try {
      const resolved = await value.call(source);
      if (resolved != null) return resolved;
    } catch {
      return undefined;
    }
  }

  return value;
}

export default class RawNodeServiceResolver {
  constructor({
    aliases = DEFAULT_ALIASES,
    containerMethods = ['make', 'resolve', 'get', 'service', 'use'],
  } = {}) {
    this.aliases = aliases;
    this.containerMethods = containerMethods;
  }

  async resolve(context, name, { required = false } = {}) {
    const candidates = this.aliases[name] || [name];
    const sources = [
      context,
      context?.services,
      context?.app,
      context?.application,
      context?.container,
      context?.app?.container,
      context?.application?.container,
    ].filter(Boolean);

    for (const source of sources) {
      for (const alias of candidates) {
        const direct = await resolveDirect(source, alias);
        if (direct != null) {
          return Object.freeze({
            name,
            alias,
            source: source === context ? 'context' : 'application',
            service: direct,
          });
        }
      }
    }

    for (const source of sources) {
      for (const method of this.containerMethods) {
        for (const alias of candidates) {
          const service = await callSafely(source, method, alias);
          if (service != null) {
            return Object.freeze({
              name,
              alias,
              source: method,
              service,
            });
          }
        }
      }
    }

    if (required) {
      throw new Error(
        `Required RawNode service [${name}] could not be resolved from aliases: ${candidates.join(', ')}`,
      );
    }

    return Object.freeze({ name, alias: null, source: null, service: null });
  }

  async resolveAll(context, names, options = {}) {
    const result = {};

    for (const name of names) {
      result[name] = await this.resolve(context, name, {
        required: Boolean(options.required?.includes?.(name)),
      });
    }

    return Object.freeze(result);
  }

  static capability(service, candidates) {
    if (!service) return null;
    return candidates.find((name) => typeof service[name] === 'function') || null;
  }

  static describe(binding) {
    if (!binding?.service) {
      return Object.freeze({
        available: false,
        alias: null,
        source: null,
        type: null,
      });
    }

    return Object.freeze({
      available: true,
      alias: binding.alias,
      source: binding.source,
      type: binding.service?.constructor?.name || typeof binding.service,
    });
  }
}

export { DEFAULT_ALIASES };
