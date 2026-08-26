'use strict';

import { ColorsConfiguration } from './ColorsConfiguration.js';
import { ColorsDisposedError } from './errors.js';
import { CompatibilityRegistry } from './CompatibilityRegistry.js';
import { ColorCapability } from '../capability/ColorCapability.js';
import { TerminalSecurityPolicy } from '../security/TerminalSecurityPolicy.js';
import { ColorsMetrics } from '../observability/ColorsMetrics.js';
import { ColorsHealth } from '../observability/ColorsHealth.js';
import { HookBus } from '../plugins/HookBus.js';
import { PluginManager } from '../plugins/PluginManager.js';
import { ThemeRegistry } from '../themes/ThemeRegistry.js';
import { registerDefaultThemes } from '../themes/presets.js';
import { AnsiRenderer } from '../renderers/AnsiRenderer.js';
import { PlainRenderer } from '../renderers/PlainRenderer.js';
import { HtmlRenderer } from '../renderers/HtmlRenderer.js';
import { TokenRenderer } from '../renderers/TokenRenderer.js';
import { TerminalSession } from '../terminal/TerminalSession.js';
import { ProgressBar } from '../components/progress/ProgressBar.js';
import { Spinner } from '../components/spinner/Spinner.js';
import { Table } from '../components/table/Table.js';
import { Box } from '../components/box/Box.js';
import { Dashboard } from '../components/dashboard/Dashboard.js';
import { StyledText, isStyledText } from '../text/StyledText.js';
import { Formatter } from '../core/text/Formatter.js';
import { DataSourceRegistry } from '../data-sources/DataSourceRegistry.js';
import palette from '../submodules/colors/palette/index.js';
import width from '../submodules/colors/width/index.js';
import conv from '../submodules/colors/convert/index.js';
import parse from '../submodules/colors/parse/index.js';

const BLOCKED_NAMES = new Set(['__proto__', 'prototype', 'constructor']);
const EFFECT_NAMES = new Set([
  'reset', 'bold', 'dim', 'italic', 'underline', 'blink',
  'inverse', 'hidden', 'strikethrough', 'overline',
]);

function isWritableStream(value) {
  return Boolean(value && typeof value === 'object' && typeof value.write === 'function');
}

function asStyleList(value) {
  if (value == null || value === false) return [];
  if (Array.isArray(value)) return value.flatMap(asStyleList);
  if (typeof value === 'string') {
    return value
      .split(/[.\s]+/)
      .map((token) => token.trim())
      .filter(Boolean);
  }
  return [value];
}

function attachSessionFactories(session, runtime) {
  if (session.__rawnodeColorsFactories === true) return session;

  // The session owns all terminal side effects. These factories only attach
  // ergonomic component constructors and never replace lifecycle primitives
  // such as renderScreen(), cursor management, or alternate-screen cleanup.
  Object.defineProperties(session, {
    runtime: { enumerable: false, configurable: true, writable: false, value: runtime },
    progress: {
      enumerable: true,
      configurable: false,
      value(options = {}) { return new ProgressBar({ ...options, session: this }); },
    },
    spinner: {
      enumerable: true,
      configurable: false,
      value(options = {}) { return new Spinner({ ...options, session: this }); },
    },
    table: {
      enumerable: true,
      configurable: false,
      value(rows = [], options = {}) { return new Table(runtime, rows, options); },
    },
    box: {
      enumerable: true,
      configurable: false,
      value(value, options = {}) { return new Box(runtime, value, options); },
    },
    dashboard: {
      enumerable: true,
      configurable: false,
      value(options = {}) { return new Dashboard(this, options); },
    },
    role: {
      enumerable: false,
      configurable: false,
      value(name) { return runtime.role(name); },
    },
    __rawnodeColorsFactories: { enumerable: false, value: true },
  });

  return session;
}

export class ColorsRuntime {
  constructor(options = {}) {
    this.config = options instanceof ColorsConfiguration ? options : new ColorsConfiguration(options);

    this.metrics = new ColorsMetrics(this.config.get('metrics', {}));
    this.hooks = new HookBus({
      ...this.config.get('hooks', {}),
      metrics: this.metrics,
    });
    this.security = new TerminalSecurityPolicy({
      ...this.config.get('security', {}),
      metrics: this.metrics,
    });
    this.capability = new ColorCapability({
      stream: this.config.get('stream'),
      forcedLevel: this.config.get('forcedLevel'),
    });

    this.dataSources = new DataSourceRegistry();
    this.themes = new ThemeRegistry(this, {
      resolveStyle: (style) => this.resolveStyle(style),
      metrics: this.metrics,
      hooks: this.hooks,
      active: this.config.get('theme.active'),
    });
    this.plugins = new PluginManager(this, {
      hooks: this.hooks,
      metrics: this.metrics,
      duplicate: this.config.get('plugins.duplicate', 'reject'),
      apiVersion: '2',
    });

    this.compatibility = new CompatibilityRegistry({ version: 'v1' });
    this.healthMonitor = new ColorsHealth(this);
    this.formatter = new Formatter(this);
    this.renderers = new Map();
    this.aliases = new Map();
    this.root = null;
    this.styleEnv = null;
    this.disposed = false;
    this._closing = null;
    this._closeResult = null;
    this._terminalSession = null;
    this._sessions = new Set();
  }

  bindRoot(root, styleEnv) {
    this.root = root;
    this.styleEnv = styleEnv;

    // Renderers receive the runtime, not just a bag of callbacks. This keeps
    // capability detection, security policy, style compilation, metrics and
    // semantic theme resolution consistent across every output target.
    this.registerRenderer('ansi', new AnsiRenderer(this));
    this.registerRenderer('plain', new PlainRenderer(this));
    this.registerRenderer('html', new HtmlRenderer(this));
    this.registerRenderer('tokens', new TokenRenderer(this));

    registerDefaultThemes(this.themes, root);
    const activeTheme = this.config.get('theme.active');
    if (activeTheme && this.themes.has(activeTheme)) this.themes.use(activeTheme);

    return this;
  }

  assertActive() {
    if (this.disposed) throw new ColorsDisposedError();
  }

  registerRenderer(name, renderer) {
    const key = String(name || '').trim().toLowerCase();
    if (!key || !renderer || typeof renderer.render !== 'function') {
      throw new TypeError('registerRenderer(name, renderer) requires a renderer with render().');
    }
    this.renderers.set(key, renderer);
    return () => {
      if (this.renderers.get(key) !== renderer) return false;
      return this.renderers.delete(key);
    };
  }

  render(value, options = {}) {
    this.assertActive();
    const target = String(options.target || 'ansi').trim().toLowerCase();
    const renderer = this.renderers.get(target);
    if (!renderer) throw new TypeError(`Unknown RawNode Colors renderer: ${target}`);
    return renderer.render(value, options);
  }

  fragment(...values) { return StyledText.fragment(...values); }
  text(value) { return StyledText.text(value); }
  isStyledText(value) { return isStyledText(value); }

  resolveStyle(input) {
    if (typeof input === 'function' && input.__rnc) return input;
    if (input == null || input === false) return this.root;

    if (Array.isArray(input)) return this.compose(...input);

    if (typeof input === 'object') {
      if (input.role) return this.role(input.role);
      const parts = [];
      if (input.effects) parts.push(...asStyleList(input.effects));
      if (input.style) parts.push(...asStyleList(input.style));
      let builder = this.resolveStyle(parts);
      if (input.fg != null) builder = builder.fg(input.fg);
      if (input.bg != null) builder = builder.bg(input.bg);
      return builder;
    }

    // A bare semantic role (for example, "success") is resolved before
    // treating the token as a named color. This is intentionally done against
    // the raw theme record to avoid ThemeRegistry -> Runtime recursion.
    if (typeof input === 'string') {
      const roleName = input.trim();
      const activeTheme = this.themes?.theme?.();
      if (activeTheme && Object.prototype.hasOwnProperty.call(activeTheme.roles, roleName)) {
        const roleDefinition = activeTheme.roles[roleName];
        if (roleDefinition !== input) return this.resolveStyle(roleDefinition);
      }
    }

    let builder = this.root;
    for (const token of asStyleList(input)) {
      if (typeof token === 'function' && token.__rnc) {
        builder = this.compose(builder, token);
        continue;
      }

      const normalized = String(token).trim();
      if (!normalized) continue;

      if (normalized.startsWith('role:') || normalized.startsWith('role=')) {
        const themed = this.role(normalized.slice(5));
        if (themed) builder = this.compose(builder, themed);
        continue;
      }

      const alias = this.aliases.get(normalized);
      if (alias) {
        builder = this.compose(builder, alias);
        continue;
      }

      const dynamic = /^(fg|bg)(?::|=|\()(.+?)(?:\))?$/.exec(normalized);
      if (dynamic) {
        builder = dynamic[1] === 'fg' ? builder.fg(dynamic[2]) : builder.bg(dynamic[2]);
        continue;
      }

      if (EFFECT_NAMES.has(normalized) || (typeof builder[normalized] === 'function' && builder[normalized].__rnc)) {
        const next = builder[normalized];
        if (typeof next === 'function' && next.__rnc) builder = next;
        continue;
      }

      try {
        builder = builder.fg(normalized);
      } catch (error) {
        this.metrics.recordError(error, 'style.resolve');
        if (this.config.get('profile') !== 'compat') throw error;
      }
    }

    return builder;
  }

  hasStyleToken(input) {
    if (typeof input === 'function' && input.__rnc) return true;
    const token = String(input ?? '').trim();
    if (!token) return false;
    if (EFFECT_NAMES.has(token)) return true;
    if (this.aliases.has(token)) return true;
    const activeTheme = this.themes?.theme?.();
    if (activeTheme && Object.prototype.hasOwnProperty.call(activeTheme.roles, token)) return true;
    if (/^(?:role|fg|bg|on)(?::|=|\()/.test(token)) return true;
    try {
      const property = this.root?.[token];
      if (typeof property === 'function' && property.__rnc) return true;
    } catch {}
    try {
      parse.parseColor(token, { strict: true });
      return true;
    } catch {
      return false;
    }
  }

  role(name) {
    return this.themes.role(String(name)) || this.aliases.get(String(name)) || this.root;
  }

  builderFromPipeline(pipeline = []) {
    let builder = this.root;
    for (const operation of pipeline || []) {
      if (operation.kind === 'effect') {
        const next = builder[operation.key];
        if (typeof next === 'function' && next.__rnc) builder = next;
      } else if (operation.kind === 'fg') builder = builder.fg(operation.data);
      else if (operation.kind === 'bg') builder = builder.bg(operation.data);
    }
    return builder;
  }

  compose(...styles) {
    const pipeline = [];
    for (const style of styles.flat(Infinity)) {
      const builder = typeof style === 'function' && style.__rnc ? style : this.resolveStyle(style);
      if (builder?.__rnc?.pipeline) pipeline.push(...builder.__rnc.pipeline);
    }
    return this.builderFromPipeline(pipeline);
  }

  compileStyle(style, options = {}) {
    const builder = typeof style === 'function' && style.__rnc ? style : this.resolveStyle(style);
    return builder.compile(options);
  }

  alias(name, style) {
    const key = String(name || '').trim();
    if (!key || BLOCKED_NAMES.has(key)) throw new TypeError('Invalid style alias name.');
    if (Object.prototype.hasOwnProperty.call(this.root, key) && !this.aliases.has(key)) {
      throw new TypeError(`Style alias [${key}] conflicts with an existing property.`);
    }
    const builder = this.resolveStyle(style);
    this.aliases.set(key, builder);
    if (!Object.prototype.hasOwnProperty.call(this.root, key)) {
      Object.defineProperty(this.root, key, {
        enumerable: true,
        configurable: true,
        get: () => this.aliases.get(key),
      });
    }
    return this.root;
  }

  removeAlias(name, expected = undefined) {
    const key = String(name || '').trim();
    if (!key || !this.aliases.has(key)) return false;
    const current = this.aliases.get(key);
    if (expected !== undefined && current !== expected) return false;
    this.aliases.delete(key);
    const descriptor = Object.getOwnPropertyDescriptor(this.root, key);
    if (descriptor?.configurable === true) {
      try { delete this.root[key]; } catch {}
    }
    return true;
  }

  format(template, ...args) {
    return this.formatter.format(template, ...args);
  }

  gradient(stops, options = {}) {
    if (!Array.isArray(stops) || stops.length < 2) throw new TypeError('gradient(stops) requires at least two colors.');
    return palette.makeGradient(stops, options, {
      parse: this.styleEnv.parseColor,
      to: conv.to,
      segmentGraphemes: width.segmentGraphemes,
      applyFG: (rgb, text) => this.root.fg(rgb)(text, { forceLevel: options.forceLevel }),
      env: { mixLinearRGB: conv.mix },
    });
  }

  link(text, url, options = {}) {
    const when = options.when || 'tty';
    const enabled = when === 'always'
      ? true
      : when === 'never'
        ? false
        : this.capability.supportsHyperlinks(options.stream || this.config.get('stream'));
    this.metrics.recordLink(enabled);
    this.hooks.emitSync('onLink', { text, url, enabled, options });
    return this.security.hyperlink(text, url, enabled);
  }

  _trackSession(session) {
    this._sessions.add(session);
    const remove = () => this._sessions.delete(session);
    session.once?.('disposed', remove);
    return session;
  }

  terminal(streamOrOptions = null, maybeOptions = {}) {
    this.assertActive();

    const options = isWritableStream(streamOrOptions)
      ? { ...maybeOptions, stream: streamOrOptions }
      : { ...(streamOrOptions || {}), ...maybeOptions };
    const stream = options.stream || this.config.get('stream');
    const terminalConfig = this.config.get('terminal', {});
    const sessionOptions = {
      ...terminalConfig,
      ...options,
      stream,
      runtime: this,
      metrics: this.metrics,
      detector: this.capability,
      maxPendingBytes: options.maxPendingBytes ?? terminalConfig.highWaterMarkBytes,
      handleSignals: options.handleSignals ?? terminalConfig.manageSignals,
    };

    if (stream === this.config.get('stream') && options.fresh !== true) {
      if (!this._terminalSession || this._terminalSession.disposed) {
        this._terminalSession = this._trackSession(
          attachSessionFactories(new TerminalSession(sessionOptions), this),
        );
      }
      return this._terminalSession;
    }

    const session = this._trackSession(
      attachSessionFactories(new TerminalSession(sessionOptions), this),
    );
    return session;
  }

  capabilities(stream = null) {
    return this.capability.snapshot(stream || this.config.get('stream'));
  }

  health() { return this.healthMonitor.snapshot(); }

  doctor() {
    const health = this.health();
    const compatibility = this.compatibility.capture(this.root);
    return {
      ok: health.ok,
      package: 'rawnode-colors',
      profile: this.config.get('profile'),
      capabilities: this.capabilities(),
      health,
      publicKeys: compatibility.length,
      plugins: this.plugins.list(),
      themes: this.themes.list(),
      renderers: Array.from(this.renderers.keys()),
      dataSources: this.dataSources.list(),
    };
  }

  snapshot() {
    return {
      profile: this.config.get('profile'),
      disposed: this.disposed,
      capabilities: this.capabilities(),
      themes: this.themes.list(),
      activeTheme: this.themes.active || null,
      plugins: this.plugins.list(),
      aliases: Array.from(this.aliases.keys()),
      renderers: Array.from(this.renderers.keys()),
      dataSources: this.dataSources.list(),
      metrics: this.metrics.snapshot(),
      terminal: this._terminalSession?.snapshot() || null,
      hooks: this.hooks.snapshot(),
    };
  }

  async close(options = {}) {
    if (this._closing) return this._closing;
    if (this._closeResult) return this._closeResult;

    this.disposed = true;
    this._closing = (async () => {
      const errors = [];
      const capture = (error, where) => {
        errors.push({ error, where });
        this.metrics.recordError(error, where);
      };

      try { await this.plugins.close(); }
      catch (error) { capture(error, 'plugins.close'); }

      try { await this.dataSources.close(); }
      catch (error) { capture(error, 'dataSources.close'); }

      const sessions = Array.from(this._sessions).reverse();
      for (const session of sessions) {
        try { await session.close({ throwOnError: options.throwOnError }); }
        catch (error) { capture(error, 'terminal.close'); }
      }

      this._sessions.clear();
      this._terminalSession = null;
      this.hooks.clear();

      const result = Object.freeze({
        closed: true,
        errors: Object.freeze(errors.map(({ error, where }) => Object.freeze({
          where,
          name: error?.name || 'Error',
          code: error?.code || null,
          message: error?.message || String(error),
        }))),
      });
      this._closeResult = result;

      if (errors.length && (options.throwOnError === true || this.config.get('profile') === 'strict')) {
        throw new AggregateError(errors.map((entry) => entry.error), 'RawNode Colors runtime disposal failed.');
      }
      return result;
    })();

    try { return await this._closing; }
    finally { this._closing = null; }
  }

  [Symbol.dispose]() { void this.close(); }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export default ColorsRuntime;
