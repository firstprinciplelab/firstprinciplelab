'use strict';

class FakerFacadeRoot {
  static app = null;
  static setApplication(app) { this.app = app; return this; }
  static getAccessor() { return 'faker'; }
  static resolveFacadeInstance() {
    if (!this.app) throw new Error('Faker facade application has not been set.');
    return this.app.resolve(this.getAccessor());
  }
}

const STATIC_MEMBERS = new Set(['app', 'setApplication', 'getAccessor', 'resolveFacadeInstance', 'prototype', 'length']);

const handler = {
  get(target, property, receiver) {
    if (typeof property === 'symbol' || STATIC_MEMBERS.has(property)) return Reflect.get(target, property, receiver);
    const instance = target.resolveFacadeInstance();
    const value = Reflect.get(instance, property);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
};

export const FakerFacade = new Proxy(FakerFacadeRoot, handler);
export const Fake = FakerFacade;
export default FakerFacade;
