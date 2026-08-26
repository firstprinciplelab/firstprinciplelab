'use strict';

let application = null;

function resolve(accessor) {
  if (!application) {
    throw new Error('RNFS facade application is not configured. Boot RNFSServiceProvider or call setFilesystemFacadeApplication(app).');
  }
  try {
    const value = application.resolve?.(accessor) ?? application.container?.resolve?.(accessor);
    if (value != null) return value;
  } catch (error) {
    throw new Error(`RNFS facade root '${accessor}' could not be resolved.`, { cause: error });
  }
  throw new Error(`RNFS facade root '${accessor}' is not bound.`);
}

function createFacade(accessor) {
  class FilesystemFacade {
    static getAccessor() { return accessor; }
    static setApplication(app) { application = app; return this; }
    static getApplication() { return application; }
    static resolveFacadeInstance() { return resolve(accessor); }
  }
  return new Proxy(FilesystemFacade, {
    get(target, property, receiver) {
      if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
      const instance = target.resolveFacadeInstance();
      const value = Reflect.get(instance, property);
      return typeof value === 'function' ? value.bind(instance) : value;
    },
  });
}

export const Storage = createFacade('storage');
export const Files = createFacade('storage');
export const FileSystem = createFacade('fs');

export function setFilesystemFacadeApplication(app) {
  application = app;
  return app;
}

export function clearFilesystemFacadeApplication(app = null) {
  if (app == null || app === application) application = null;
}
