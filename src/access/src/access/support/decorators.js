'use strict';

export function policy(model, Policy) {
  return function decorate(target) {
    target.policyModel = model;
    target.policyClass = Policy || target;
    return target;
  };
}

export function ability(name) {
  return function decorate(_target, _key, descriptor) {
    descriptor.value.ability = name;
    return descriptor;
  };
}
