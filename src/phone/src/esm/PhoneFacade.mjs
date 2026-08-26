
'use strict';

export class PhoneFacadeBase {
  static app = null;
  static setApplication(app) { this.app = app; }
  static getAccessor() { return 'phone'; }
  static resolveFacadeInstance() { if (!this.app) throw new Error('Phone facade application instance has not been set'); return this.app.resolve(this.getAccessor()); }
}

export const PhoneFacade = new Proxy(PhoneFacadeBase, {
  get(target, property, receiver) {
    if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
    const instance = target.resolveFacadeInstance();
    const value = instance[property];
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

export default PhoneFacade;
