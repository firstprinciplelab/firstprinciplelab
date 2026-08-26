'use strict';

import { CommandInputError } from '../errors/ConsoleError.js';
import { commandNamespace, firstToken, normalizeName } from '../support/values.js';

const CACHE = new Map();
const DEFAULT_CACHE_MAX = 2_048;

function splitDescription(body) {
  let quote = null;
  for (let index = 0; index < body.length - 2; index++) {
    const char = body[index];
    if ((char === '"' || char === "'") && body[index - 1] !== '\\') quote = quote === char ? null : quote || char;
    if (!quote && body.slice(index, index + 3) === ' : ') {
      return [body.slice(0, index).trim(), body.slice(index + 3).trim()];
    }
  }
  return [body.trim(), ''];
}

function extractBlocks(signature) {
  const input = String(signature || '').trim();
  if (!input) throw new CommandInputError('Command signature cannot be empty.');
  const name = firstToken(input);
  const blocks = [];
  let depth = 0;
  let start = -1;
  let quote = null;
  for (let index = name.length; index < input.length; index++) {
    const char = input[index];
    if ((char === '"' || char === "'") && input[index - 1] !== '\\') quote = quote === char ? null : quote || char;
    if (quote) continue;
    if (char === '{') {
      if (depth === 0) start = index + 1;
      depth++;
    } else if (char === '}') {
      depth--;
      if (depth < 0) throw new CommandInputError(`Malformed command signature [${input}].`, { signature: input });
      if (depth === 0 && start !== -1) {
        blocks.push(input.slice(start, index));
        start = -1;
      }
    }
  }
  if (depth !== 0) throw new CommandInputError(`Unclosed placeholder in command signature [${input}].`, { signature: input });
  return { input, name, blocks };
}

function unquote(value) {
  const input = String(value ?? '').trim();
  if ((input.startsWith('"') && input.endsWith('"')) || (input.startsWith("'") && input.endsWith("'"))) {
    return input.slice(1, -1).replace(/\\([\\'"nrt])/g, (_match, char) => ({ n: '\n', r: '\r', t: '\t' }[char] || char));
  }
  return input;
}

function parseArgument(body, description, position) {
  let source = body.trim();
  let variadic = null;
  let optional = false;
  let defaultValue;

  if (source.endsWith('?*')) {
    optional = true;
    variadic = '*';
    source = source.slice(0, -2);
  } else if (source.endsWith('?+')) {
    optional = false;
    variadic = '+';
    source = source.slice(0, -2);
  } else if (source.endsWith('*') || source.endsWith('+')) {
    variadic = source.at(-1);
    optional = variadic === '*';
    source = source.slice(0, -1);
  } else if (source.endsWith('?')) {
    optional = true;
    source = source.slice(0, -1);
  }

  const equal = source.indexOf('=');
  if (equal !== -1) {
    defaultValue = unquote(source.slice(equal + 1));
    source = source.slice(0, equal);
    optional = true;
  }

  const name = String(source || '').trim();
  if (!/^[a-zA-Z_][a-zA-Z0-9_.-]*$/.test(name)) {
    throw new CommandInputError(`Invalid argument definition [${body}].`, { definition: body });
  }

  return Object.freeze({
    kind: 'argument',
    name,
    position,
    description,
    required: !optional && variadic !== '*',
    optional,
    variadic,
    defaultValue,
  });
}

function parseOptionToken(token) {
  const source = String(token || '').trim();
  if (!source) return null;
  const prefix = source.startsWith('--') ? '--' : source.startsWith('-') ? '-' : '';
  if (!prefix) throw new CommandInputError(`Invalid option alias [${source}].`, { option: source });
  let body = source.slice(prefix.length);
  let valueMode = 'none';
  let repeatable = false;
  let defaultValue;

  const equal = body.indexOf('=');
  if (equal !== -1) {
    const suffix = body.slice(equal + 1);
    body = body.slice(0, equal);
    if (suffix === '*') {
      valueMode = 'required';
      repeatable = true;
    } else if (suffix === '?') {
      valueMode = 'optional';
    } else if (suffix === '') {
      valueMode = 'required';
    } else {
      valueMode = 'optional';
      defaultValue = unquote(suffix);
    }
  }

  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(body)) {
    throw new CommandInputError(`Invalid option name [${source}].`, { option: source });
  }
  return { prefix, name: body, valueMode, repeatable, defaultValue };
}

function parseOption(body, description) {
  const rawTokens = body.split('|').map((item) => item.trim()).filter(Boolean);
  const parsed = rawTokens.map(parseOptionToken).filter(Boolean);
  const long = parsed.find((item) => item.prefix === '--') || parsed[0];
  if (!long) throw new CommandInputError(`Invalid option definition [${body}].`, { definition: body });
  const aliases = parsed.filter((item) => item !== long).map((item) => item.name);
  const valueCarrier = parsed.find((item) => item.valueMode !== 'none') || long;
  const negated = long.name.startsWith('no-') && valueCarrier.valueMode === 'none';
  const canonical = negated ? long.name.slice(3) : long.name;
  return Object.freeze({
    kind: 'option',
    name: canonical,
    declaredName: long.name,
    aliases: Object.freeze(aliases),
    description,
    valueMode: valueCarrier.valueMode,
    repeatable: valueCarrier.repeatable,
    defaultValue: valueCarrier.defaultValue,
    negated,
    boolean: valueCarrier.valueMode === 'none',
  });
}

export class SignatureDefinition {
  constructor(signature, options = {}) {
    const { input, name, blocks } = extractBlocks(signature);
    this.signature = input;
    this.name = normalizeName(name);
    this.namespace = options.namespace || commandNamespace(this.name);
    this.arguments = [];
    this.options = [];

    for (const raw of blocks) {
      const [body, description] = splitDescription(raw);
      if (!body) continue;
      if (body.startsWith('-')) this.options.push(parseOption(body, description));
      else this.arguments.push(parseArgument(body, description, this.arguments.length));
    }

    const variadic = this.arguments.findIndex((argument) => argument.variadic);
    if (variadic !== -1 && variadic !== this.arguments.length - 1) {
      throw new CommandInputError(`Variadic argument [${this.arguments[variadic].name}] must be last.`, { signature: input });
    }

    this.argumentMap = new Map(this.arguments.map((argument) => [argument.name, argument]));
    this.optionMap = new Map();
    for (const option of this.options) {
      for (const key of new Set([option.name, option.declaredName, ...option.aliases])) {
        if (this.optionMap.has(key)) throw new CommandInputError(`Duplicate option alias [${key}] in [${input}].`);
        this.optionMap.set(key, option);
      }
    }
    Object.freeze(this.arguments);
    Object.freeze(this.options);
    Object.freeze(this);
  }

  toJSON() {
    return {
      signature: this.signature,
      name: this.name,
      namespace: this.namespace,
      arguments: this.arguments.map((item) => ({ ...item })),
      options: this.options.map((item) => ({ ...item, aliases: [...item.aliases] })),
    };
  }
}

export class SignatureCompiler {
  static compile(signature, options = {}) { return defaultCompiler.compile(signature, options); }
  static clear() { defaultCompiler.clear(); }

  constructor(options = {}) {
    this.maxItems = Math.max(16, Number(options.maxItems) || DEFAULT_CACHE_MAX);
    this.cache = options.cache || CACHE;
  }

  compile(signature, options = {}) {
    const key = String(signature || '').trim();
    if (!key) throw new CommandInputError('Command signature cannot be empty.');
    if (this.cache.has(key)) {
      const value = this.cache.get(key);
      this.cache.delete(key);
      this.cache.set(key, value);
      return value;
    }
    const definition = new SignatureDefinition(key, options);
    this.cache.set(key, definition);
    while (this.cache.size > this.maxItems) this.cache.delete(this.cache.keys().next().value);
    return definition;
  }

  clear() { this.cache.clear(); }
}

const defaultCompiler = new SignatureCompiler();
export function compileSignature(signature, options = {}) { return defaultCompiler.compile(signature, options); }
export default SignatureCompiler;
