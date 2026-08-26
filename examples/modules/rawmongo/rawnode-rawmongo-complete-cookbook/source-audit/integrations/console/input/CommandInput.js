'use strict';

import { ArgvTokenizer } from './ArgvTokenizer.js';
import { compileSignature } from './SignatureCompiler.js';
import { CommandInputError } from '../errors/ConsoleError.js';

export class CommandInput {
  constructor(definition, tokenized, options = {}) {
    this.definition = definition;
    this.raw = Object.freeze(tokenized.raw.slice(1));
    this.argv = tokenized.raw;
    this.invokedAs = tokenized.commandName;
    this.commandName = tokenized.commandName;
    this.positionals = tokenized.positionals;
    this.options = tokenized.options;
    this.global = tokenized.global || Object.freeze({});
    this.occurrences = tokenized.occurrences;
    this.unknownOptions = tokenized.unknown;
    this.tokens = tokenized.tokens;
    this.bytes = tokenized.bytes;
    this.arguments = Object.freeze(assignArguments(definition, tokenized.positionals, options));
    this._validate(options);
    Object.freeze(this);
  }

  static parse(signature, argv = [], options = {}) {
    const definition = typeof signature === 'string' ? compileSignature(signature) : signature;
    const tokenizer = options.tokenizer || new ArgvTokenizer(options.limits || {});
    const raw = Array.isArray(argv) ? argv.map(String) : [];
    const invokedAs = String(options.invokedAs || definition.name);
    const includesCommand = options.includesCommand === true
      || (options.includesCommand !== false && raw[0]?.toLowerCase() === definition.name);
    const tokens = includesCommand ? raw : [invokedAs, ...raw];
    const tokenized = tokenizer.tokenize(tokens, definition, options);
    return new CommandInput(definition, tokenized, options);
  }

  _validate(options) {
    if (options.validateRequiredArguments === true) {
      for (const definition of this.definition.arguments) {
        const value = this.arguments[definition.name];
        const missing = definition.variadic
          ? !Array.isArray(value) || value.length === 0
          : value === undefined || value === null || value === '';
        if (definition.required && missing) {
          throw new CommandInputError(`Missing required argument [${definition.name}].`, {
            command: this.definition.name,
            argument: definition.name,
            signature: this.definition.signature,
          });
        }
      }
    }
  }

  argument(name, fallback = undefined) {
    const value = this.arguments[String(name || '').replace(/[?*+]$/, '')];
    return value === undefined ? fallback : value;
  }

  option(name, fallback = undefined) {
    const key = String(name || '').replace(/^--?/, '');
    const definition = this.definition.optionMap.get(key);
    const value = this.options[definition?.name || key];
    return value === undefined ? fallback : value;
  }

  hasOption(name) {
    const key = String(name || '').replace(/^--?/, '');
    const definition = this.definition.optionMap.get(key);
    return Object.prototype.hasOwnProperty.call(this.options, definition?.name || key);
  }

  count(name) {
    const key = String(name || '').replace(/^--?/, '');
    const definition = this.definition.optionMap.get(key);
    return Number(this.occurrences[definition?.name || key] || 0);
  }

  namedArguments() { return { ...this.arguments }; }
  optionValues() { return { ...this.options }; }
  positionalValues() {
    return this.definition.arguments
      .map((definition) => this.arguments[definition.name])
      .filter((value) => value !== undefined);
  }

  payload() {
    return {
      ...this.arguments,
      ...this.options,
      _: [...this.positionals],
      command: this.definition.name,
    };
  }

  toJSON() {
    return {
      command: this.definition.name,
      invokedAs: this.invokedAs,
      raw: [...this.raw],
      arguments: { ...this.arguments },
      options: { ...this.options },
      unknownOptions: [...this.unknownOptions],
      bytes: this.bytes,
    };
  }
}

function assignArguments(definition, positionals, options) {
  const output = Object.create(null);
  let cursor = 0;
  for (const argument of definition.arguments) {
    if (argument.variadic) {
      output[argument.name] = positionals.slice(cursor);
      cursor = positionals.length;
      continue;
    }
    const value = positionals[cursor++];
    output[argument.name] = value === undefined ? argument.defaultValue : value;
  }
  if (cursor < positionals.length && options.rejectExtraArguments === true) {
    throw new CommandInputError(`Too many arguments for [${definition.name}].`, {
      command: definition.name,
      extra: positionals.slice(cursor),
    });
  }
  return output;
}

export default CommandInput;
