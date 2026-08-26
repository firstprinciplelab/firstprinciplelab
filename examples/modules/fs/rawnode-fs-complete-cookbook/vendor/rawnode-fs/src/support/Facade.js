'use strict';

import { AsyncLocalStorage } from 'node:async_hooks';

const applicationContext = new AsyncLocalStorage();

export class Facade {
  static app = null;

  static setApplication(app) {
    this.app = app;
    Facade.app = app;
    return app;
  }

  static clearApplication(app = undefined) {
    if (app === undefined || this.app === app) this.app = null;
    if (app === undefined || Facade.app === app) Facade.app = null;
  }

  static getApplication() {
    return applicationContext.getStore() || this.app || Facade.app || null;
  }

  static runWithApplication(app, callback) {
    if (typeof callback !== 'function') throw new TypeError('Facade.runWithApplication(app, callback) requires a function.');
    return applicationContext.run(app, callback);
  }

  static async runWithApplicationAsync(app, callback) {
    return await this.runWithApplication(app, async () => await callback());
  }

  static getAccessor() {
    throw new Error('Facade does not implement getAccessor method.');
  }

  static resolveFacadeInstance() {
    const application = this.getApplication();
    if (!application) {
      throw new Error(
        'Facade application instance has not been set. Call Facade.setApplication(app) or run inside Facade.runWithApplication(app, fn).',
      );
    }

    return application.resolve(this.getAccessor());
  }
}

const FacadeHandler = {
  get(target, property, receiver) {
    if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);

    const instance = target.resolveFacadeInstance();
    if (!instance) throw new Error(`Facade root not resolved for accessor: ${String(target.getAccessor())}`);

    const value = Reflect.get(instance, property, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },

  set(target, property, value, receiver) {
    if (Reflect.has(target, property)) return Reflect.set(target, property, value, receiver);
    const instance = target.resolveFacadeInstance();
    return Reflect.set(instance, property, value, instance);
  },

  has(target, property) {
    if (Reflect.has(target, property)) return true;
    const instance = target.resolveFacadeInstance();
    return property in instance;
  },
};

export const createFacade = (FacadeClass) => new Proxy(FacadeClass, FacadeHandler);
export const runWithFacadeApplication = (app, callback) => Facade.runWithApplication(app, callback);


