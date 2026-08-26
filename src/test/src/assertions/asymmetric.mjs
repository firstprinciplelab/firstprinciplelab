'use strict';

import { equals, matchObject } from './diff.mjs';

class AsymmetricMatcher {
  constructor(sample, inverse = false) { this.sample = sample; this.inverse = inverse; }
  matches(value) { return false; }
  asymmetricMatch(value) { const result = this.matches(value); return this.inverse ? !result : result; }
  toString() { return `${this.inverse ? 'Not' : ''}${this.constructor.name}`; }
}

export class Any extends AsymmetricMatcher {
  matches(value) {
    if (this.sample === String) return typeof value === 'string' || value instanceof String;
    if (this.sample === Number) return typeof value === 'number' || value instanceof Number;
    if (this.sample === Function) return typeof value === 'function';
    if (this.sample === Boolean) return typeof value === 'boolean' || value instanceof Boolean;
    if (this.sample === BigInt) return typeof value === 'bigint';
    if (this.sample === Symbol) return typeof value === 'symbol';
    if (this.sample === Object) return value !== null && typeof value === 'object';
    return value instanceof this.sample;
  }
}
export class Anything extends AsymmetricMatcher { matches(value) { return value !== null && value !== undefined; } }
export class ObjectContaining extends AsymmetricMatcher { matches(value) { return matchObject(value, this.sample); } }
export class ArrayContaining extends AsymmetricMatcher {
  matches(value) { return Array.isArray(value) && this.sample.every((expected) => value.some((actual) => equals(actual, expected))); }
}
export class StringContaining extends AsymmetricMatcher { matches(value) { return typeof value === 'string' && value.includes(String(this.sample)); } }
export class StringMatching extends AsymmetricMatcher {
  matches(value) {
    if (typeof value !== 'string') return false;
    const expression = this.sample instanceof RegExp ? this.sample : new RegExp(String(this.sample));
    expression.lastIndex = 0;
    return expression.test(value);
  }
}

export class CloseTo extends AsymmetricMatcher {
  constructor(sample, digits = 2, inverse = false) { super(sample, inverse); this.digits = digits; }
  matches(value) { return typeof value === 'number' && Math.abs(value - this.sample) < Math.pow(10, -this.digits) / 2; }
}

export function asymmetricFactories(inverse = false) {
  return {
    any: (sample) => new Any(sample, inverse),
    anything: () => new Anything(undefined, inverse),
    objectContaining: (sample) => new ObjectContaining(sample, inverse),
    arrayContaining: (sample) => new ArrayContaining(sample, inverse),
    stringContaining: (sample) => new StringContaining(sample, inverse),
    stringMatching: (sample) => new StringMatching(sample, inverse),
    closeTo: (sample, digits) => new CloseTo(sample, digits, inverse),
  };
}
