'use strict';

/** Standalone-safe RawNode Auth facade. */
class AuthFacadeRoot {
  static app = null;
  static setApplication(app) { this.app = app; return this; }
  static getAccessor() { return 'auth'; }
  static resolveFacadeInstance() {
    const app = this.app || globalThis.app || globalThis.RawNode?.app || null;
    if (!app) throw new Error('Auth facade application instance has not been set.');
    const accessor = this.getAccessor();
    const value = app.resolve?.(accessor) ?? app.container?.resolve?.(accessor) ?? app[accessor] ?? null;
    if (!value) throw new Error(`Auth facade root [${accessor}] is not registered.`);
    return value;
  }
}

const handler = {
  get(target, property, receiver) {
    if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
    const instance = target.resolveFacadeInstance();
    const value = Reflect.get(instance, property);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
};

export const Auth = new Proxy(AuthFacadeRoot, handler);
export { AuthFacadeRoot as AuthFacade };
export default Auth;
