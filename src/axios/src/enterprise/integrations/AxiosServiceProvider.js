'use strict';

import defaultConfig from '../../../config/axios.js';
import { AxiosManager } from '../client/AxiosManager.js';
import { HttpFacade } from '../client/HttpFacade.js';

function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; } catch { return fallback; } }
function configGet(config, key, fallback) {
  try { if (typeof config?.get === 'function') { const value = config.get(key); return value === undefined ? fallback : value; } }
  catch {}
  let cursor = config;
  for (const part of String(key).split('.')) cursor = cursor?.[part];
  return cursor === undefined ? fallback : cursor;
}
function singleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new Error(`Application container cannot bind singleton [${key}].`);
}
function alias(app, aliasName, original) {
  try { if (typeof app?.container?.alias === 'function') return app.container.alias(aliasName, original); } catch {}
  return singleton(app, aliasName, () => safeResolve(app, original));
}
function tag(app, key, value = 'console.command') { try { app?.container?.tag?.(key, value); } catch {} }

export class AxiosDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'axios:doctor'; this.description = 'Inspect RawNode Axios health, profiles, transports, pools, circuits, workers, and security policy.'; }
  async handle() { const manager = safeResolve(this.app, 'axios.manager'); return { ok: manager?.health?.().ok !== false, health: manager?.health?.(), diagnostics: manager?.diagnostics?.() }; }
}
export class AxiosClientsCommand {
  constructor(app) { this.app = app; this.signature = 'axios:clients'; this.description = 'List configured and instantiated RawNode Axios clients.'; }
  async handle() { const manager = safeResolve(this.app, 'axios.manager'); return { default: manager?.defaultName, clients: manager?.names?.() || [] }; }
}
export class AxiosPoolsCommand {
  constructor(app) { this.app = app; this.signature = 'axios:pools'; this.description = 'Inspect outbound HTTP connection pools and scheduler pressure.'; }
  async handle() {
    const manager = safeResolve(this.app, 'axios.manager');
    return Object.fromEntries((manager?.names?.() || []).map((name) => {
      try { const client = manager.client(name); return [name, { scheduler: client.scheduler.snapshot(), transports: client.transports.diagnostics() }]; }
      catch (error) { return [name, { error: error.message }]; }
    }));
  }
}

export class AxiosServiceProvider {
  static dependencies = ['app'];
  static priority = 25;

  constructor(app) { this.app = app; this.manager = null; }

  register() {
    const app = this.app;
    singleton(app, 'axios.manager', () => {
      const configService = safeResolve(app, 'config');
      const configured = configGet(configService, 'axios', defaultConfig) || defaultConfig;
      this.manager = new AxiosManager({
        config: configured,
        default: configured.default,
        logger: safeResolve(app, 'logger') || safeResolve(app, 'log'),
        events: safeResolve(app, 'events'),
      });
      return this.manager;
    });
    singleton(app, 'axios', () => safeResolve(app, 'axios.manager').default());
    alias(app, 'axios.client', 'axios');
    alias(app, 'http.client', 'axios');
    singleton(app, 'http', () => new HttpFacade(safeResolve(app, 'axios.manager')));
    singleton(app, 'axios.metrics', () => safeResolve(app, 'axios').metrics);
    singleton(app, 'axios.health', () => safeResolve(app, 'axios').health);
    singleton(app, 'axios.cache', () => safeResolve(app, 'axios').cache);
    singleton(app, 'axios.security', () => safeResolve(app, 'axios').security);
    singleton(app, 'axios.interceptors', () => safeResolve(app, 'axios').interceptors);

    singleton(app, 'command.axios.doctor', () => new AxiosDoctorCommand(app));
    singleton(app, 'command.axios.clients', () => new AxiosClientsCommand(app));
    singleton(app, 'command.axios.pools', () => new AxiosPoolsCommand(app));
    for (const key of ['command.axios.doctor', 'command.axios.clients', 'command.axios.pools']) tag(app, key);

    if (typeof app.axios !== 'function') Object.defineProperty(app, 'axios', { configurable: true, value: (name = undefined) => safeResolve(app, 'axios.manager').client(name) });
    if (typeof app.http !== 'function') Object.defineProperty(app, 'http', { configurable: true, value: (name = undefined) => safeResolve(app, 'axios.manager').client(name) });
  }

  async boot() {
    const manager = safeResolve(this.app, 'axios.manager');
    const environment = process.env.APP_ENV || process.env.NODE_ENV;
    if (environment === 'production') for (const name of manager?.names?.() || []) manager.client(name).freeze();
  }

  async teardown() { await (this.manager || safeResolve(this.app, 'axios.manager'))?.close?.(); }
}

export default AxiosServiceProvider;
