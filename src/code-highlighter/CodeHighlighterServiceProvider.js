'use strict';

import defaultConfig from '../../config/code-highlighter.js';
import { CodeHighlighterManager } from './CodeHighlighterManager.js';
import { CodeHighlighterViewBridge } from './view/CodeHighlighterViewBridge.js';
import { CodeHighlighterFacade } from './CodeHighlighterFacade.js';
import { CodeHighlighterServerRenderer } from './server/CodeHighlighterServerRenderer.js';
import { CODE_HIGHLIGHTER_COMMANDS } from './console/commands.js';
import { installCodeHighlighterEnterpriseStudio } from './studio/enterprise/index.js';

export class CodeHighlighterServiceProvider {
  static dependencies = ['app'];
  static priority = 34;

  constructor(app) { this.app = app; this.manager = null; this.viewBridge = null; this.serverRenderer = null; }

  register() {
    const app = this.app;
    bind(app, 'singleton', 'code-highlighter', () => {
      const configured = configGet(resolve(app, 'config'), 'code-highlighter', defaultConfig) || defaultConfig;
      this.manager = new CodeHighlighterManager({
        app,
        config: mergeConfig(defaultConfig, configured),
        events: resolve(app, 'events'),
        logger: resolve(app, 'logger'),
        root: app?.rootPath || app?.basePath,
      });
      return this.manager;
    });
    for (const alias of ['highlighter', 'code.highlighter', 'docs.highlighter']) bind(app, 'singleton', alias, () => resolve(app, 'code-highlighter'));
    bind(app, 'singleton', 'code-highlighter.registry', () => resolve(app, 'code-highlighter').runtime.registry);
    bind(app, 'singleton', 'code-highlighter.metrics', () => resolve(app, 'code-highlighter').runtime.metrics);
    bind(app, 'singleton', 'code-highlighter.studio', () => resolve(app, 'code-highlighter').studio);
    bind(app, 'singleton', 'code-highlighter.view', () => {
      this.viewBridge = new CodeHighlighterViewBridge({ manager: resolve(app, 'code-highlighter') }); return this.viewBridge;
    });
    bind(app, 'singleton', 'code-highlighter.server', () => {
      const manager = resolve(app, 'code-highlighter');
      this.serverRenderer = new CodeHighlighterServerRenderer({
        manager,
        workerCount: manager.config.worker.serverSize || undefined,
        workerThresholdBytes: manager.config.worker.serverThresholdBytes,
        maxQueued: manager.config.worker.serverMaxQueued,
        timeoutMs: manager.config.worker.timeoutMs,
        workerFailurePolicy: manager.config.worker.serverFailurePolicy,
      });
      return this.serverRenderer;
    });
    bind(app, 'singleton', 'code-highlighter.renderer', () => resolve(app, 'code-highlighter.server'));

    CODE_HIGHLIGHTER_COMMANDS.forEach((Command, index) => {
      const key = `command.code-highlighter.${index}.${Command.name}`;
      bind(app, 'singleton', key, () => new Command(app));
      try { (app.container || app)?.tag?.(key, 'console.command'); } catch {}
    });

    CodeHighlighterFacade.setApplication(app);
    defineHelper(app, 'codeHighlighter', () => resolve(app, 'code-highlighter'));
    defineHelper(app, 'highlightCode', (source, language, options) => resolve(app, 'code-highlighter').highlight(source, language, options));
    defineHelper(app, 'renderCodeAsync', (source, options) => resolve(app, 'code-highlighter.server').renderAsync(source, options));

    this.enterpriseStudio = installCodeHighlighterEnterpriseStudio(app, { provider: this });
  }

  async boot() {
    const manager = resolve(this.app, 'code-highlighter');
    if (!manager?.config?.enabled) return;
    const view = resolve(this.app, 'view');
    if (view) resolve(this.app, 'code-highlighter.view')?.register?.(view);
    const environment = String(process.env.APP_ENV || process.env.NODE_ENV || '').toLowerCase();
    if (manager.config.freezeInProduction && ['production', 'prod'].includes(environment)) manager.freeze();
  }

  async teardown() { await this.enterpriseStudio?.close?.(); this.enterpriseStudio = null; await this.serverRenderer?.close?.(); this.serverRenderer = null; this.manager?.close?.(); this.manager = null; this.viewBridge = null; }
}

function bind(app, kind, key, factory) { if (typeof app?.[kind] === 'function') return app[kind](key, factory); if (typeof app?.bind === 'function') return app.bind(key, factory); throw new Error(`Application container cannot bind [${key}].`); }
function resolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
function configGet(config, key, fallback) { try { const value = config?.get?.(key); return value === undefined ? fallback : value; } catch { return fallback; } }
function mergeConfig(base, value) { return { ...base, ...value, limits: { ...base.limits, ...(value?.limits || {}) }, cache: { ...base.cache, ...(value?.cache || {}) }, worker: { ...base.worker, ...(value?.worker || {}) }, ssr: { ...base.ssr, ...(value?.ssr || {}) }, observability: { ...base.observability, ...(value?.observability || {}) }, studio: { ...base.studio, ...(value?.studio || {}) } }; }
function defineHelper(app, name, value) { try { if (!(name in app)) Object.defineProperty(app, name, { configurable: true, value }); } catch {} }

export default CodeHighlighterServiceProvider;
