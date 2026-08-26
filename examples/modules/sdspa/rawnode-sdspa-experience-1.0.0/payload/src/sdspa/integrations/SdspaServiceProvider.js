'use strict';

import { SdspaConfiguration } from '../core/SdspaConfiguration.js';
import { SdspaProtocol } from '../protocol/SdspaProtocol.js';
import { SdspaManifest } from '../server/SdspaManifest.js';
import { SdspaMiddleware } from '../server/SdspaMiddleware.js';
import { SdspaManager } from '../server/SdspaManager.js';
import { SdspaAssetRegistry } from '../assets/SdspaAssetRegistry.js';
import { SdspaSecurityPolicy } from '../security/SdspaSecurityPolicy.js';
import { SdspaMetrics } from '../observability/SdspaMetrics.js';
import { SdspaTrace } from '../observability/SdspaTrace.js';
import { SdspaHealth } from '../observability/SdspaHealth.js';
import { SdspaDiagnostics } from '../observability/SdspaDiagnostics.js';
import { SDSPA_COMMANDS } from '../console/index.js';
import { installSdspaStudio } from '../studio/index.js';
import {
  SdspaApplicationRegistry,
  SdspaConventionResolver,
  SdspaDescriptorCompiler,
  SdspaExperienceManager,
} from '../application/index.js';
import { configGet, safeHas, safeResolve, sanitizeObject } from '../support.js';

const COMMAND_TAG = 'console.command';
const PROVIDER_BINDINGS = Object.freeze([
  'sdspa', 'sdspa.manager', 'sdspa.config', 'sdspa.settings', 'sdspa.manifest',
  'sdspa.middleware', 'sdspa.protocol', 'sdspa.assets', 'sdspa.security',
  'sdspa.metrics', 'sdspa.trace', 'sdspa.health', 'sdspa.diagnostics',
  'sdspa.applications', 'sdspa.conventions', 'sdspa.compiler', 'sdspa.experience',
]);

export class SdspaServiceProvider {
  static dependencies = ['app'];
  static priority = 7;

  constructor(app) { this.app = app; this.configuration = null; this.manager = null; this.booted = false; this.closed = false; }

  register() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const configured = configGet(config, 'sdspa', {});
    this.configuration = SdspaConfiguration.from(configured);

    this._singleton('sdspa.config', () => this.configuration);
    this._singleton('sdspa.settings', () => sanitizeObject(this.configuration.toJSON(), { maxDepth: 24, maxKeys: 10_000, maxArray: 10_000 }));
    this._singleton('sdspa.protocol', () => new SdspaProtocol({ configuration: this.configuration }));
    this._singleton('sdspa.manifest', () => new SdspaManifest(this.configuration.value.manifest));
    this._singleton('sdspa.assets', () => new SdspaAssetRegistry(this.configuration.value.manifest));
    this._singleton('sdspa.security', () => new SdspaSecurityPolicy({
      ...this.configuration.value.security,
      allowedModulePrefixes: this.configuration.value.assets.allowedModulePrefixes,
      assetAllowedOrigins: this.configuration.value.assets.allowedOrigins,
    }));
    this._singleton('sdspa.metrics', () => new SdspaMetrics(this.configuration.value.metrics));
    this._singleton('sdspa.trace', () => new SdspaTrace(this.configuration.value.trace));
    this._singleton('sdspa.applications', () => new SdspaApplicationRegistry(
      this.configuration.value.authoring?.limits || {},
    ));
    this._singleton('sdspa.conventions', () => new SdspaConventionResolver({
      viewRoot: this.configuration.value.authoring?.viewRoot,
      defaultApplication: this.configuration.value.authoring?.defaultApplication,
    }));
    this._singleton('sdspa.compiler', () => new SdspaDescriptorCompiler({
      app,
      configuration: this.configuration,
      registry: safeResolve(app, 'sdspa.applications'),
      conventions: safeResolve(app, 'sdspa.conventions'),
      exposeOrigins: this.configuration.value.authoring?.exposeOrigins === true,
    }));
    this._singleton('sdspa.experience', () => new SdspaExperienceManager({
      app,
      configuration: this.configuration,
      registry: safeResolve(app, 'sdspa.applications'),
      conventions: safeResolve(app, 'sdspa.conventions'),
      compiler: safeResolve(app, 'sdspa.compiler'),
    }));
    this._singleton('sdspa.manager', () => {
      this.manager = new SdspaManager(app, {
        configuration: this.configuration,
        protocol: safeResolve(app, 'sdspa.protocol'),
        manifest: safeResolve(app, 'sdspa.manifest'),
        assets: safeResolve(app, 'sdspa.assets'),
        security: safeResolve(app, 'sdspa.security'),
        metrics: safeResolve(app, 'sdspa.metrics'),
        trace: safeResolve(app, 'sdspa.trace'),
        experience: safeResolve(app, 'sdspa.experience'),
      });
      return this.manager;
    });
    this._singleton('sdspa', () => safeResolve(app, 'sdspa.manager'));
    this._singleton('sdspa.middleware', () => new SdspaMiddleware({
      configuration: this.configuration,
      manager: safeResolve(app, 'sdspa.manager'),
      protocol: safeResolve(app, 'sdspa.protocol'),
      metrics: safeResolve(app, 'sdspa.metrics'),
    }));
    this._singleton('middleware.sdspa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('middleware.serverSpa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('middleware.rawnodeSpa', () => safeResolve(app, 'sdspa.middleware'));
    this._singleton('sdspa.health', () => new SdspaHealth({
      manager: safeResolve(app, 'sdspa.manager'),
      manifest: safeResolve(app, 'sdspa.manifest'),
      metrics: safeResolve(app, 'sdspa.metrics'),
      configuration: this.configuration,
    }));
    this._singleton('sdspa.diagnostics', () => new SdspaDiagnostics({
      app,
      manager: safeResolve(app, 'sdspa.manager'),
      configuration: this.configuration,
      health: safeResolve(app, 'sdspa.health'),
      metrics: safeResolve(app, 'sdspa.metrics'),
      trace: safeResolve(app, 'sdspa.trace'),
    }));

    this._registerCommands();
    installSdspaStudio(app, { provider: this, configuration: this.configuration });
    if (typeof app.sdspa !== 'function') app.sdspa = () => app.resolve('sdspa');
    if (typeof app.sdspaExperience !== 'function') app.sdspaExperience = () => app.resolve('sdspa.experience');
    return this;
  }

  async boot() {
    if (this.booted || this.closed || this.configuration.value.enabled === false) return this;
    await safeResolve(this.app, 'sdspa.experience')?.boot?.({
      router: safeResolve(this.app, 'router'),
    });
    this._registerRouteAliases();
    this._installGlobalMiddleware();
    this._registerDiagnosticsRoutes();
    this.booted = true;
    return this;
  }

  async teardown() {
    if (this.closed) return;
    this.closed = true;
    try { await safeResolve(this.app, 'sdspa.manager')?.close?.(); } catch {}
    this.manager = null;
    this.booted = false;
  }

  _singleton(key, factory) {
    if (safeHas(this.app, key)) return;
    if (typeof this.app?.singleton === 'function') this.app.singleton(key, factory);
    else this.app?.container?.singleton?.(key, factory);
  }

  _registerCommands() {
    const container = this.app?.container || this.app;
    for (const CommandClass of SDSPA_COMMANDS) {
      const signature = String(CommandClass.signature || new CommandClass(this.app).signature || '').split(/\s+/)[0];
      if (!signature) continue;
      const key = `command.${signature.replace(/:/g, '.')}`;
      this._singleton(key, () => new CommandClass(this.app));
      try { container?.tag?.(key, COMMAND_TAG); } catch {}
    }
  }

  _registerRouteAliases() {
    const router = safeResolve(this.app, 'router');
    const middleware = safeResolve(this.app, 'sdspa.middleware');
    if (!router || !middleware) return;
    const aliases = { sdspa: middleware, serverSpa: middleware, rawnodeSpa: middleware };
    if (typeof router.alias === 'function') {
      for (const [name, value] of Object.entries(aliases)) if (!router.middlewareMap?.[name]) router.alias(name, value);
    } else if (typeof router.aliases === 'function') router.aliases(aliases);
  }

  _installGlobalMiddleware() {
    const settings = this.configuration.value.middlewareLayer;
    if (settings.enabled === false || settings.global === false) return;
    const middleware = safeResolve(this.app, 'sdspa.middleware');
    const stack = safeResolve(this.app, 'kernel.global');
    if (Array.isArray(stack)) {
      if (!stack.some((entry) => entry === middleware || entry?.__rawnodeSdspaMiddleware)) stack.push(middleware);
    } else if (!safeHas(this.app, 'kernel.global')) this._singleton('kernel.global', () => [middleware]);
  }

  _registerDiagnosticsRoutes() {
    const settings = this.configuration.value.diagnostics;
    if (settings.enabled === false || settings.internalRoutes !== true) return;
    const router = safeResolve(this.app, 'router');
    if (!router?.get) return;
    const base = String(settings.basePath || '/__rawnode/sdspa').replace(/\/+$/, '');
    const authorize = typeof settings.authorize === 'function' ? settings.authorize : null;
    const add = (path, name, handler) => {
      if (router.has?.('GET', path)) return;
      router.get(path, async (req, res) => {
        if (authorize && await authorize(req, res) !== true) return res.status(404).send('Not Found');
        return await handler(req, res);
      });
      router.withoutSession?.();
      router.name?.(name);
    };
    add(base, 'diagnostics.sdspa', (_req, res) => res.json(safeResolve(this.app, 'sdspa.diagnostics')?.snapshot?.() || {}));
    add(`${base}/routes`, 'diagnostics.sdspa.routes', (_req, res) => res.json(safeResolve(this.app, 'sdspa.manifest')?.snapshot?.() || {}));
    add(`${base}/config`, 'diagnostics.sdspa.config', (_req, res) => res.json(safeResolve(this.app, 'sdspa.settings') || {}));
    add(`${base}/metrics`, 'diagnostics.sdspa.metrics', (req, res) => {
      const metrics = safeResolve(this.app, 'sdspa.metrics');
      if (String(req?.header?.('accept') || '').includes('text/plain')) return res.type('text/plain').send(metrics?.prometheus?.() || '');
      return res.json(metrics?.snapshot?.() || {});
    });
  }
}

export { PROVIDER_BINDINGS as SDSPA_PROVIDER_BINDINGS };
export default SdspaServiceProvider;
