'use strict';

export class Conditionable {
  when(condition, truthy, falsy = null) {
    const value = typeof condition === 'function' ? condition(this) : condition;
    if (value) return typeof truthy === 'function' ? truthy(this, value) ?? this : this;
    return typeof falsy === 'function' ? falsy(this, value) ?? this : this;
  }
  unless(condition, truthy, falsy = null) {
    const value = typeof condition === 'function' ? condition(this) : condition;
    return this.when(!value, truthy, falsy);
  }
  whenEmpty(truthy, falsy = null) { return this.when(isEmpty(this), truthy, falsy); }
  whenNotEmpty(truthy, falsy = null) { return this.when(!isEmpty(this), truthy, falsy); }
}
function isEmpty(value) {
  if (value == null) return true;
  if (typeof value === 'string' || Array.isArray(value)) return value.length === 0;
  if (value instanceof Map || value instanceof Set) return value.size === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}
export default Conditionable;
