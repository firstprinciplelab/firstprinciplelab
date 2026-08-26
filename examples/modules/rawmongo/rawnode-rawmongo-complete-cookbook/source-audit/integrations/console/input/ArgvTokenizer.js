'use strict';

import { CommandInputError } from '../errors/ConsoleError.js';

export const GLOBAL_OPTIONS = Object.freeze([
  { name: 'help', aliases: ['h'], valueMode: 'none', boolean: true, global: true },
  { name: 'version', aliases: ['V'], valueMode: 'none', boolean: true, global: true },
  { name: 'quiet', aliases: ['q'], valueMode: 'none', boolean: true, global: true },
  { name: 'verbose', aliases: ['v'], valueMode: 'none', boolean: true, repeatable: true, global: true },
  { name: 'json', aliases: [], valueMode: 'none', boolean: true, global: true },
  { name: 'jsonl', aliases: [], valueMode: 'none', boolean: true, global: true },
  { name: 'plain', aliases: [], valueMode: 'none', boolean: true, global: true },
  { name: 'format', aliases: [], valueMode: 'required', boolean: false, global: true },
  { name: 'no-color', aliases: [], valueMode: 'none', boolean: true, global: true },
  { name: 'no-ansi', aliases: [], valueMode: 'none', boolean: true, global: true },
  { name: 'ansi', aliases: [], valueMode: 'none', boolean: true, global: true },
  { name: 'no-interaction', aliases: ['n'], valueMode: 'none', boolean: true, global: true },
  { name: 'yes', aliases: ['y'], valueMode: 'none', boolean: true, global: true },
  { name: 'force', aliases: ['f'], valueMode: 'none', boolean: true, global: true },
  { name: 'profile', aliases: [], valueMode: 'required', boolean: false, global: true },
  { name: 'timeout', aliases: [], valueMode: 'required', boolean: false, global: true },
  { name: 'tenant', aliases: [], valueMode: 'required', boolean: false, global: true },
  { name: 'correlation-id', aliases: [], valueMode: 'required', boolean: false, global: true },
  { name: 'trace', aliases: [], valueMode: 'none', boolean: true, global: true },
]);

function optionIndexes(definition) {
  const long = new Map();
  const short = new Map();
  const all = [...GLOBAL_OPTIONS, ...(definition?.options || [])];
  for (const option of all) {
    const normalized = { ...option, aliases: [...(option.aliases || [])] };
    long.set(normalized.name, normalized);
    if (normalized.declaredName) long.set(normalized.declaredName, normalized);
    for (const alias of normalized.aliases) {
      if (alias.length === 1) short.set(alias, normalized);
      else long.set(alias, normalized);
    }
  }
  return { long, short };
}

function setOption(state, definition, value, token) {
  const key = definition.name;
  state.occurrences[key] = (state.occurrences[key] || 0) + 1;
  if (definition.repeatable) {
    const current = state.options[key];
    if (!Array.isArray(current)) state.options[key] = current === undefined ? [] : [current];
    state.options[key].push(value);
  } else state.options[key] = value;
  if (definition.global) state.global[key] = state.options[key];
  state.tokens.push({ kind: 'option', token, name: key, value });
}

function setUnknown(state, name, value, token, options) {
  state.unknown.push(token);
  state.tokens.push({ kind: 'unknown-option', token, name, value });
  if (options.rejectUnknownOptions) {
    throw new CommandInputError(`Unknown option [${token}].`, {
      option: token,
      command: state.commandName,
    });
  }
  if (!name) return;
  state.occurrences[name] = (state.occurrences[name] || 0) + 1;
  const current = state.options[name];
  if (current === undefined) state.options[name] = value;
  else if (Array.isArray(current)) current.push(value);
  else state.options[name] = [current, value];
}

export class ArgvTokenizer {
  constructor(options = {}) {
    this.maxTokens = Math.max(1, Number(options.maxTokens) || 10_000);
    this.maxBytes = Math.max(1, Number(options.maxBytes) || 16 * 1024 * 1024);
  }

  tokenize(argv = [], definition = null, options = {}) {
    const raw = Array.from(argv || [], (value) => String(value));
    if (raw.length > this.maxTokens) throw new CommandInputError(`Command input exceeds ${this.maxTokens} tokens.`);
    const bytes = raw.reduce((total, token) => total + Buffer.byteLength(token), 0);
    if (bytes > this.maxBytes) throw new CommandInputError(`Command input exceeds ${this.maxBytes} bytes.`);

    const { long, short } = optionIndexes(definition);
    const state = {
      raw,
      commandName: raw[0] || definition?.name || '',
      positionals: [],
      options: Object.create(null),
      global: Object.create(null),
      occurrences: Object.create(null),
      unknown: [],
      tokens: [],
      terminated: false,
      bytes,
    };

    for (let index = 1; index < raw.length; index++) {
      const token = raw[index];
      if (state.terminated) {
        state.positionals.push(token);
        state.tokens.push({ kind: 'positional', token });
        continue;
      }
      if (token === '--') {
        state.terminated = true;
        state.tokens.push({ kind: 'terminator', token });
        continue;
      }

      if (token.startsWith('--') && token.length > 2) {
        const equal = token.indexOf('=');
        const declared = token.slice(2, equal === -1 ? undefined : equal);
        let option = long.get(declared);
        let negated = false;
        if (!option && declared.startsWith('no-')) {
          option = long.get(declared.slice(3));
          negated = !!option?.boolean;
        }

        if (!option) {
          let value = equal === -1 ? undefined : token.slice(equal + 1);
          if (value === undefined) {
            const next = raw[index + 1];
            if (next !== undefined && (!next.startsWith('-') || /^-\d/.test(next))) {
              value = next;
              index++;
            }
          }
          setUnknown(state, declared, value === undefined ? true : value, token, options);
          continue;
        }

        if (option.boolean) {
          const value = negated || declared.startsWith('no-')
            ? false
            : equal === -1
              ? true
              : parseBooleanLiteral(token.slice(equal + 1), true);
          setOption(state, option, value, token);
          continue;
        }

        let value = equal === -1 ? undefined : token.slice(equal + 1);
        if (value === undefined && option.valueMode !== 'none') {
          const next = raw[index + 1];
          if (next !== undefined && (option.valueMode === 'required' || !next.startsWith('-') || /^-\d/.test(next))) {
            value = next;
            index++;
          }
        }
        if (value === undefined) {
          if (option.valueMode === 'required') {
            throw new CommandInputError(`Option [--${declared}] requires a value.`, { option: declared });
          }
          value = option.defaultValue ?? true;
        }
        setOption(state, option, value, token);
        continue;
      }

      if (token.startsWith('-') && token.length > 1 && !/^-\d/.test(token)) {
        const body = token.slice(1);
        let cursor = 0;
        while (cursor < body.length) {
          const alias = body[cursor];
          const option = short.get(alias);
          if (!option) {
            setUnknown(state, alias, true, `-${alias}`, options);
            cursor++;
            continue;
          }
          if (option.boolean) {
            setOption(state, option, true, `-${alias}`);
            cursor++;
            continue;
          }
          let value = body.slice(cursor + 1);
          if (value.startsWith('=')) value = value.slice(1);
          if (!value) {
            const next = raw[index + 1];
            if (next !== undefined) { value = next; index++; }
          }
          if (!value && option.valueMode === 'required') {
            throw new CommandInputError(`Option [-${alias}] requires a value.`, { option: alias });
          }
          setOption(state, option, value || option.defaultValue || true, `-${alias}`);
          cursor = body.length;
        }
        continue;
      }

      state.positionals.push(token);
      state.tokens.push({ kind: 'positional', token });
    }

    for (const option of [...GLOBAL_OPTIONS, ...(definition?.options || [])]) {
      if (state.options[option.name] === undefined && option.defaultValue !== undefined) {
        state.options[option.name] = option.defaultValue;
        if (option.global) state.global[option.name] = option.defaultValue;
      }
    }

    return Object.freeze({
      ...state,
      raw: Object.freeze([...state.raw]),
      positionals: Object.freeze([...state.positionals]),
      options: Object.freeze({ ...state.options }),
      global: Object.freeze({ ...state.global }),
      occurrences: Object.freeze({ ...state.occurrences }),
      unknown: Object.freeze([...state.unknown]),
      tokens: Object.freeze([...state.tokens]),
    });
  }
}

function parseBooleanLiteral(value, fallback) {
  const input = String(value || '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(input)) return true;
  if (['0', 'false', 'no', 'off'].includes(input)) return false;
  return fallback;
}

export default ArgvTokenizer;
