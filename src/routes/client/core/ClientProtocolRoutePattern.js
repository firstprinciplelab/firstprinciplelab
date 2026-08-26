'use strict';

import {
  clientRouteError,
} from './errors/ClientProtocolRouteError.js';

const PARAMETER_NAME = /^[A-Za-z_][A-Za-z0-9_]*/u;

/**
 * Compiled route/event pattern used by protocol-native client routers.
 *
 * Parameter tokens are recognized only at the start of a pattern or after a
 * path/datagram segment separator (`/` or `.`). This distinction is critical
 * for native event names such as `device:telemetry`: the colon there is part
 * of the literal event name, not a route parameter marker.
 */
export class ClientProtocolRoutePattern {
  constructor(pattern, options = {}) {
    this.pattern = String(pattern || '').trim();
    this.separator = options.separator || inferSeparator(this.pattern);
    this.encode = options.encode !== false;
    this.tokens = scanParameters(this.pattern);
    this.parameterNames = this.tokens.map((token) => token.name);
    this.regexp = compile(this.pattern, this.tokens);
    Object.freeze(this.tokens);
    Object.freeze(this.parameterNames);
  }

  interpolate(parameters = {}) {
    if (!this.tokens.length) return this.pattern;

    let cursor = 0;
    let output = '';

    for (const token of this.tokens) {
      output += this.pattern.slice(cursor, token.index);

      const value = parameters?.[token.name];
      if (value == null || value === '') {
        throw clientRouteError(
          `Missing route parameter '${token.name}' for '${this.pattern}'.`,
          'CLIENT_ROUTE_PARAMETER_MISSING',
          {
            details: {
              parameter: token.name,
              pattern: this.pattern,
            },
          },
        );
      }

      const normalized = String(value);
      output += this.encode && this.separator === '/'
        ? encodeURIComponent(normalized)
        : normalized;

      cursor = token.index + token.length;
    }

    output += this.pattern.slice(cursor);
    return output;
  }

  match(value) {
    const match = this.regexp.exec(String(value || ''));
    if (!match) return null;

    const parameters = Object.create(null);
    for (let index = 0; index < this.parameterNames.length; index++) {
      const raw = match[index + 1];
      parameters[this.parameterNames[index]] = this.separator === '/'
        ? safeDecode(raw)
        : raw;
    }
    return parameters;
  }

  get dynamic() {
    return this.parameterNames.length > 0;
  }
}

function inferSeparator(pattern) {
  if (pattern.includes('/')) return '/';
  if (pattern.includes('.')) return '.';
  return ':';
}

function scanParameters(pattern) {
  const tokens = [];

  for (let index = 0; index < pattern.length; index++) {
    if (pattern[index] !== ':') continue;

    const before = pattern[index - 1] || '';
    if (index !== 0 && before !== '/' && before !== '.') continue;

    const match = pattern.slice(index + 1).match(PARAMETER_NAME);
    if (!match) continue;

    tokens.push(Object.freeze({
      index,
      length: 1 + match[0].length,
      name: match[0],
    }));

    index += match[0].length;
  }

  return tokens;
}

function compile(pattern, tokens) {
  if (!pattern) return /^$/u;

  let cursor = 0;
  let source = '^';

  for (const token of tokens) {
    source += escapeRegex(pattern.slice(cursor, token.index));
    source += parameterExpression(pattern, token.index, token.length);
    cursor = token.index + token.length;
  }

  source += escapeRegex(pattern.slice(cursor));
  source += '$';

  return new RegExp(source, 'u');
}

function parameterExpression(pattern, index, length) {
  const before = pattern[index - 1] || '';
  const after = pattern[index + length] || '';

  if (before === '/' || after === '/') return '([^/]+)';
  if (before === '.' || after === '.') return '([^.]+)';
  return '([^./:]+)';
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default ClientProtocolRoutePattern;
