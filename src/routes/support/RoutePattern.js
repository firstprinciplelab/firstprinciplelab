'use strict';

import { normalizeName } from './safe.js';

export class RoutePattern {
  constructor(pattern, options = {}) {
    this.pattern = normalizeName(pattern, { label: 'route pattern', maxLength: options.maxLength || 512 });
    this.separator = options.separator || '/';
    this.maxSegments = Number(options.maxSegments || 64);
    this.tokens = compileTokens(this.pattern, this.separator, this.maxSegments);
    this.dynamic = this.tokens.some((token) => token.type !== 'static');
    this.score = this.tokens.reduce((score, token) => score + (token.type === 'static' ? 10 : token.type === 'param' ? 4 : 1), 0);
    Object.freeze(this.tokens);
  }

  match(value, constraints = null) {
    const parts = split(value, this.separator);
    const params = Object.create(null);
    let cursor = 0;
    for (let index = 0; index < this.tokens.length; index++) {
      const token = this.tokens[index];
      if (token.type === 'wildcard') {
        const rest = parts.slice(cursor).join(this.separator);
        params[token.name] = rest;
        cursor = parts.length;
        break;
      }
      if (cursor >= parts.length) return null;
      const current = parts[cursor++];
      if (token.type === 'static') {
        if (current !== token.value) return null;
      } else {
        const constraint = constraints?.get?.(token.name) || constraints?.[token.name];
        if (!matchesConstraint(constraint, current)) return null;
        params[token.name] = current;
      }
    }
    if (cursor !== parts.length) return null;
    return params;
  }
}

export function compareRoutePatterns(left, right) {
  return right.score - left.score || right.tokens.length - left.tokens.length || left.pattern.localeCompare(right.pattern);
}

function compileTokens(pattern, separator, maxSegments) {
  const parts = split(pattern, separator);
  if (parts.length > maxSegments) throw new TypeError(`Route pattern exceeds ${maxSegments} segments.`);
  let wildcard = false;
  const names = new Set();
  return parts.map((part, index) => {
    if (part.startsWith('*')) {
      if (wildcard || index !== parts.length - 1) throw new TypeError('A wildcard is allowed only once and must be the final segment.');
      wildcard = true;
      const name = part.slice(1) || 'wildcard';
      validateParam(name, names);
      return Object.freeze({ type: 'wildcard', name });
    }
    if (part.startsWith(':')) {
      const name = part.slice(1);
      validateParam(name, names);
      return Object.freeze({ type: 'param', name });
    }
    return Object.freeze({ type: 'static', value: part });
  });
}

function split(value, separator) {
  const string = String(value || '');
  if (separator === '/') return string.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  return string.split(separator).filter((item) => item.length > 0);
}
function validateParam(name, names) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new TypeError(`Invalid route parameter '${name}'.`);
  if (names.has(name)) throw new TypeError(`Duplicate route parameter '${name}'.`);
  names.add(name);
}
function matchesConstraint(constraint, value) {
  if (!constraint) return true;
  if (typeof constraint === 'function') return constraint(value) === true;
  if (constraint instanceof RegExp) { constraint.lastIndex = 0; return constraint.test(value); }
  if (Array.isArray(constraint)) return constraint.includes(value);
  return String(constraint) === String(value);
}

export default RoutePattern;


