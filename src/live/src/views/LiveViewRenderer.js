'use strict';

import { performance } from 'node:perf_hooks';
import {
  LIVE_VIEW_FORMAT,
  normalizeLiveViewDescriptor,
} from './LiveViewDescriptor.js';
import { LiveViewError } from './LiveViewError.js';
import { LiveViewFormatRegistry } from './LiveViewFormatRegistry.js';
import { LiveViewRenderContext } from './LiveViewRenderContext.js';
import { RnvLiveViewAdapter } from './adapters/RnvLiveViewAdapter.js';
import { MarkdownLiveViewAdapter } from './adapters/MarkdownLiveViewAdapter.js';
import { DocsLiveViewAdapter } from './adapters/DocsLiveViewAdapter.js';

export class LiveViewRenderer {
  constructor(options = {}) {
    this.app = options.app || null;
    this.view = options.view || null;
    this.runtime = options.runtime || null;
    this.logger = options.logger || this.runtime?.logger || console;
    this.metrics = options.metrics || this.runtime?.metrics || null;
    this.production = options.production === true;
    this.config = normalizeConfig(options.config || {});
    this.registry = options.registry || createDefaultLiveViewRegistry({
      production: this.production,
      config: this.config,
    });
    this.stats = {
      createdAt: Date.now(),
      renders: 0,
      failures: 0,
      warmups: 0,
      totalDurationMs: 0,
      formats: Object.create(null),
    };
    this.closed = false;
  }

  descriptor(componentOrView) {
    const input = componentOrView?.constructor?.view ?? componentOrView;
    return normalizeLiveViewDescriptor(input, {
      defaultFormat: LIVE_VIEW_FORMAT.RNV,
      defaultTrust: this.config.defaultTrust,
      maxDescriptorDepth: this.config.maxDescriptorDepth,
    });
  }

  async render(component, renderOptions = {}) {
    if (this.closed) {
      throw new LiveViewError('RawNode Live view renderer is closed.', {
        code: 'LIVE_VIEW_RENDER_FAILED',
        status: 503,
        retryable: true,
      });
    }

    const started = performance.now();
    let descriptor = null;
    try {
      descriptor = this.descriptor(component);
      if (descriptor.format !== LIVE_VIEW_FORMAT.RNV && this.config.markdown?.enabled === false) {
        throw new LiveViewError('RawNode Live Markdown views are disabled by configuration.', {
          code: 'LIVE_MARKDOWN_DISABLED',
          status: 503,
          details: { format: descriptor.format },
        });
      }

      const adapter = this.registry.resolve(descriptor.format);
      const context = this.createContext(component, descriptor, renderOptions);
      const result = await adapter.render(context);
      const durationMs = performance.now() - started;

      this.stats.renders++;
      this.stats.totalDurationMs += durationMs;
      this.stats.formats[descriptor.format] = (this.stats.formats[descriptor.format] || 0) + 1;
      component._lastLiveViewRender = Object.freeze({
        ...result,
        html: undefined,
        durationMs,
      });

      this.metrics?.inc?.('live_view_renders_total', 1, { format: descriptor.format, trust: descriptor.trust });
      this.metrics?.observe?.('live_view_render_duration_ms', durationMs, { format: descriptor.format });
      return result;
    } catch (error) {
      this.stats.failures++;
      const wrapped = error instanceof LiveViewError
        ? error
        : LiveViewError.wrap(error, {
          code: 'LIVE_VIEW_RENDER_FAILED',
          message: this.production
            ? 'The Live view could not be rendered.'
            : (error?.message || 'RawNode Live view rendering failed.'),
          details: { format: descriptor?.format || null },
        });
      this.metrics?.inc?.('live_view_render_errors_total', 1, { format: descriptor?.format || 'unknown' });
      throw wrapped;
    }
  }

  async renderHtml(component, renderOptions = {}) {
    return (await this.render(component, renderOptions)).html;
  }

  async inspect(componentOrDescriptor, options = {}) {
    const component = componentOrDescriptor?.constructor?.view !== undefined
      ? componentOrDescriptor
      : options.component || null;
    const descriptor = component
      ? this.descriptor(component)
      : normalizeLiveViewDescriptor(componentOrDescriptor, {
        defaultTrust: this.config.defaultTrust,
        maxDescriptorDepth: this.config.maxDescriptorDepth,
      });
    const adapter = this.registry.resolve(descriptor.format);
    const context = this.createContext(component, descriptor, options);
    return typeof adapter.inspect === 'function'
      ? await adapter.inspect(context)
      : { format: descriptor.format, view: descriptor.name, options: descriptor.options };
  }

  async warm(componentOrDescriptor, options = {}) {
    const component = componentOrDescriptor?.constructor?.view !== undefined
      ? componentOrDescriptor
      : options.component || null;
    const descriptor = component
      ? this.descriptor(component)
      : normalizeLiveViewDescriptor(componentOrDescriptor, {
        defaultTrust: this.config.defaultTrust,
        maxDescriptorDepth: this.config.maxDescriptorDepth,
      });
    const adapter = this.registry.resolve(descriptor.format);
    const context = this.createContext(component, descriptor, options);
    this.stats.warmups++;
    if (typeof adapter.warm === 'function') return await adapter.warm(context);
    await adapter.render(context);
    return true;
  }

  createContext(component, descriptor, renderOptions = {}) {
    return new LiveViewRenderContext({
      component,
      descriptor,
      renderer: this,
      registry: this.registry,
      app: this.app || component?.app,
      view: this.view || component?.view,
      runtime: this.runtime || component?.live,
      logger: this.logger,
      metrics: this.metrics,
      production: this.production,
      config: this.config,
      renderOptions,
    });
  }

  manifest() {
    return Object.freeze({
      liveViews: 'rawnode-live-views',
      version: 1,
      production: this.production,
      closed: this.closed,
      formats: this.registry.list(),
      registry: this.registry.snapshot(),
      markdown: publicMarkdownConfig(this.config.markdown),
      stats: this.snapshot(),
    });
  }

  health() {
    const view = this.view || safeResolve(this.app, 'view');
    const required = {
      rnv: typeof view?.render === 'function',
      markdown: this.config.markdown?.enabled === false || typeof view?.compileMarkdown === 'function',
      docs: this.config.markdown?.enabled === false || typeof view?.renderDocs === 'function',
    };
    return Object.freeze({
      ok: !this.closed && Object.values(required).every(Boolean),
      closed: this.closed,
      required,
      formats: this.registry.list().map((entry) => entry.format),
      markdown: publicMarkdownConfig(this.config.markdown),
    });
  }

  snapshot() {
    const averageDurationMs = this.stats.renders > 0
      ? this.stats.totalDurationMs / this.stats.renders
      : 0;
    return Object.freeze({
      createdAt: this.stats.createdAt,
      uptimeMs: Date.now() - this.stats.createdAt,
      renders: this.stats.renders,
      failures: this.stats.failures,
      warmups: this.stats.warmups,
      averageDurationMs,
      formats: { ...this.stats.formats },
    });
  }

  async close() {
    if (this.closed) return false;
    this.closed = true;
    return true;
  }
}

export function createDefaultLiveViewRegistry(options = {}) {
  const registry = new LiveViewFormatRegistry({
    production: options.production === true,
    duplicatePolicy: options.config?.duplicatePolicy,
    allowUnregister: options.config?.allowUnregister === true,
  });

  registry.register('rnv', new RnvLiveViewAdapter(), {
    aliases: ['view', 'html'],
    extension: '.rnv',
    canonical: true,
  });
  registry.register('markdown', new MarkdownLiveViewAdapter(), {
    aliases: ['md'],
    extension: '.md',
    canonical: true,
  });
  registry.register('docs', new DocsLiveViewAdapter(), {
    aliases: ['documentation', 'docs-markdown'],
    extension: '.md',
    canonical: true,
  });

  if (options.production === true || options.config?.freeze === true) registry.freeze();
  return registry;
}

export function createLiveViewRenderer(options = {}) {
  return new LiveViewRenderer(options);
}

function normalizeConfig(input = {}) {
  const config = input && typeof input === 'object' ? input : {};
  const markdown = config.markdown && typeof config.markdown === 'object' ? config.markdown : {};
  return Object.freeze({
    defaultTrust: String(config.defaultTrust || 'application'),
    maxDescriptorDepth: boundedInteger(config.maxDescriptorDepth, 8, 1, 32),
    duplicatePolicy: config.duplicatePolicy || undefined,
    allowUnregister: config.allowUnregister === true,
    freeze: config.freeze === true,
    markdown: Object.freeze({
      enabled: markdown.enabled !== false,
      allowUntrustedTokens: markdown.allowUntrustedTokens === true,
      liveComponents: Object.freeze({
        enabled: markdown.liveComponents?.enabled !== false,
        allow: freezeList(markdown.liveComponents?.allow),
        deny: freezeList(markdown.liveComponents?.deny),
        requireStableKey: markdown.liveComponents?.requireStableKey !== false,
        maxPerRender: boundedInteger(markdown.liveComponents?.maxPerRender, 64, 0, 1024),
        maxDepth: boundedInteger(markdown.liveComponents?.maxDepth, 16, 1, 128),
        maxPropBytes: boundedInteger(markdown.liveComponents?.maxPropBytes, 64 * 1024, 256, 1024 * 1024),
        exposeSlot: markdown.liveComponents?.exposeSlot === true,
      }),
    }),
  });
}

function publicMarkdownConfig(config = {}) {
  return Object.freeze({
    enabled: config.enabled !== false,
    allowUntrustedTokens: config.allowUntrustedTokens === true,
    liveComponents: {
      enabled: config.liveComponents?.enabled !== false,
      allowCount: config.liveComponents?.allow?.length || 0,
      denyCount: config.liveComponents?.deny?.length || 0,
      requireStableKey: config.liveComponents?.requireStableKey !== false,
      maxPerRender: config.liveComponents?.maxPerRender,
      maxDepth: config.liveComponents?.maxDepth,
      maxPropBytes: config.liveComponents?.maxPropBytes,
    },
  });
}

function freezeList(value) {
  if (value == null || value === '') return Object.freeze([]);
  const list = Array.isArray(value) ? value : String(value).split(',');
  return Object.freeze(Array.from(new Set(list.map((entry) => String(entry).trim()).filter(Boolean))).slice(0, 512));
}

function boundedInteger(value, fallback, min, max) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}

export default LiveViewRenderer;
