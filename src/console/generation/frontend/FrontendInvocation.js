'use strict';

export function normalizeFrontendInvocation(commandName, methodArgs = [], instance = null) {
  const processTokens = tokensAfterCommand(commandName, process.argv.slice(2));
  const parsed = parseTokens(processTokens);
  const contexts = flatten(methodArgs).filter(isObject);

  for (const context of contexts) {
    mergeKnownOptions(parsed.options, context.options);
    mergeKnownOptions(parsed.options, context.flags);
    mergeKnownOptions(parsed.options, safeCall(context, 'opts'));
    mergeKnownOptions(parsed.options, safeCall(context?.input, 'options'));

    const name = firstDefined(
      context.name,
      context.args?.name,
      context.arguments?.name,
      safeCall(context, 'argument', 'name'),
      safeCall(context?.input, 'argument', 'name'),
    );
    if (name != null && parsed.positionals.length === 0) parsed.positionals.push(String(name));

    const positional = context.args;
    if (Array.isArray(positional)) {
      for (const value of positional) if (typeof value === 'string' && !value.startsWith('--')) parsed.positionals.push(value);
    }
  }

  const logger = discoverLogger(contexts, instance);
  return {
    commandName,
    positionals: unique(parsed.positionals),
    options: parsed.options,
    logger,
    raw: processTokens,
    contexts,
  };
}

export function parseTokens(tokens = []) {
  const positionals = [];
  const options = Object.create(null);
  let positionalOnly = false;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = String(tokens[index]);
    if (positionalOnly) { positionals.push(token); continue; }
    if (token === '--') { positionalOnly = true; continue; }
    if (!token.startsWith('--')) { positionals.push(token); continue; }

    if (token.startsWith('--no-')) {
      options[toCamel(token.slice(5))] = false;
      continue;
    }

    const body = token.slice(2);
    const equals = body.indexOf('=');
    if (equals >= 0) {
      options[toCamel(body.slice(0, equals))] = coerce(body.slice(equals + 1));
      continue;
    }

    const key = toCamel(body);
    const next = tokens[index + 1];
    if (next != null && !String(next).startsWith('--')) {
      options[key] = coerce(next);
      index += 1;
    } else {
      options[key] = true;
    }
  }

  return { positionals, options };
}

export function option(invocation, key, fallback = undefined) {
  const value = invocation?.options?.[key];
  return value === undefined ? fallback : value;
}

export function booleanOption(invocation, key, fallback = false) {
  const value = option(invocation, key, fallback);
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const text = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(text)) return true;
  if (['0', 'false', 'no', 'off', ''].includes(text)) return false;
  return Boolean(value);
}

function tokensAfterCommand(commandName, argv) {
  const aliases = new Set([commandName, commandName.replace(/^make:/, '')]);
  const index = argv.findIndex((value) => aliases.has(value));
  return index >= 0 ? argv.slice(index + 1) : argv;
}

function mergeKnownOptions(target, source) {
  if (!isObject(source)) return;
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) target[toCamel(key)] = value;
  }
}

function discoverLogger(contexts, instance) {
  const candidates = [instance, ...contexts, ...contexts.map((item) => item?.io), ...contexts.map((item) => item?.output)];
  const call = (method, fallback, message) => {
    for (const candidate of candidates) {
      if (typeof candidate?.[method] === 'function') return candidate[method](message);
    }
    fallback(message);
  };
  return Object.freeze({
    info: (message) => call('info', console.log, message),
    success: (message) => call('success', console.log, message),
    warn: (message) => call('warn', console.warn, message),
    error: (message) => call('error', console.error, message),
    line: (message = '') => call('line', console.log, message),
  });
}

function safeCall(target, method, ...args) {
  try { return typeof target?.[method] === 'function' ? target[method](...args) : undefined; }
  catch { return undefined; }
}
function flatten(values) { return values.flatMap((value) => Array.isArray(value) ? flatten(value) : [value]); }
function firstDefined(...values) { return values.find((value) => value !== undefined && value !== null && value !== ''); }
function unique(values) { return [...new Set(values)]; }
function isObject(value) { return value != null && typeof value === 'object'; }
function toCamel(value) { return String(value).replace(/[-_]+([a-zA-Z0-9])/g, (_, letter) => letter.toUpperCase()); }
function coerce(value) {
  const text = String(value);
  if (/^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return Number(text);
  if (text.includes(',')) return text.split(',').map((item) => item.trim()).filter(Boolean);
  return text;
}
