'use strict';

export class SensitiveValue {
  constructor(value) { this.value = value; }
  reveal() { return this.value; }
  toString() { return '[REDACTED]'; }
  toJSON() { return '[REDACTED]'; }
  [Symbol.for('nodejs.util.inspect.custom')]() { return '[REDACTED]'; }
}

export default SensitiveValue;
