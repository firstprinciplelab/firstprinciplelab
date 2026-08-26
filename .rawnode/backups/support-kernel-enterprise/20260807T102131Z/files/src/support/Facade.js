export class Facade {
  // 1. Static property to hold the app instance
  static app = null;

  /**
   * Set the application instance.
   * This is called by Application.js constructor.
   */
  static setApplication(app) {
    this.app = app;
  }

  /**
   * The key to resolve from the Container.
   * Subclasses must override this (e.g., return 'router').
   */
  static getAccessor() {
    throw new Error('Facade does not implement getAccessor method.');
  }

  /**
   * Resolve the real instance from the app container.
   */
  static resolveFacadeInstance() {
    const accessor = this.getAccessor();
    
    // 2. Use the static property, NOT global.app
    if (!this.app) {
      throw new Error('Facade application instance has not been set. Did you call Facade.setApplication(this) in Application.js?');
    }

    return this.app.resolve(accessor); 
  }
}

// The Proxy Handler that makes the magic happen
const FacadeHandler = {
  get: function (target, prop, receiver) {
    // If the property exists on the Facade class itself (like setApplication), return it
    if (Reflect.has(target, prop)) {
      return Reflect.get(target, prop, receiver);
    }

    // Otherwise, resolve the instance and forward the call
    const instance = target.resolveFacadeInstance();
    
    if (!instance) throw new Error(`Facade root not resolved for accessor: ${target.getAccessor()}`);

    const value = Reflect.get(instance, prop);

    // If it's a function, bind it to the instance so 'this' works correctly
    if (typeof value === 'function') {
      return value.bind(instance);
    }

    return value;
  }
};

/**
 * Helper to create a proxied Facade
 */
export const createFacade = (Class) => {
  return new Proxy(Class, FacadeHandler);
};