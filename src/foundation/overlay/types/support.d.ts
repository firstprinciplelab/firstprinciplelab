import type { Application } from './foundation.js';

export class Facade {
  static app: Application | null;
  static setApplication(app: Application): Application;
  static clearApplication(app?: Application): void;
  static getApplication(): Application | null;
  static runWithApplication<T>(app: Application, callback: () => T): T;
  static runWithApplicationAsync<T>(app: Application, callback: () => Promise<T>): Promise<T>;
  static getAccessor(): unknown;
  static resolveFacadeInstance<T = unknown>(): T;
}

export function createFacade<T extends typeof Facade>(FacadeClass: T): T;
export function runWithFacadeApplication<T>(app: Application, callback: () => T): T;
