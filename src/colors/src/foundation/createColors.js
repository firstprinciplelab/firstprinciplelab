'use strict';

import { Buffer } from 'node:buffer';
import originalObject from '../submodules/colors/core.js';
import width from '../submodules/colors/width/index.js';
import { padEndVisible, padStartVisible } from '../core/unicode/TerminalWidth.js';
import parse from '../submodules/colors/parse/index.js';
import conv from '../submodules/colors/convert/index.js';
import degrade from '../submodules/colors/degrade/index.js';
import Inline, { renderFormatWithBaseStack } from '../submodules/color-functions/index.js';
import { createStyleRoot } from '../submodules/colors/style/index.js';
import { ColorsRuntime } from './ColorsRuntime.js';
import { StyledText } from '../text/StyledText.js';
import { Formatter } from '../core/text/Formatter.js';
import { attachLegacySurface } from '../compat/v1/attachLegacy.js';

function defineValue(target, name, value, options = {}) {
  if (Object.prototype.hasOwnProperty.call(target, name)) return false;
  Object.defineProperty(target, name, {
    enumerable: options.enumerable !== false,
    configurable: options.configurable === true,
    writable: options.writable === true,
    value,
  });
  return true;
}

function defineGetter(target, name, getter, options = {}) {
  if (Object.prototype.hasOwnProperty.call(target, name)) return false;
  Object.defineProperty(target, name, {
    enumerable: options.enumerable !== false,
    configurable: options.configurable === true,
    get: getter,
  });
  return true;
}

function legacyStats(metrics) {
  const snapshot = metrics.snapshot();
  return {
    colors_apply_total: snapshot.colors_apply_total,
    colors_degrade_total: snapshot.colors_degrade_total,
    colors_strip_bytes_total: snapshot.colors_strip_bytes_total,
    colors_visible_length_total: snapshot.colors_visible_length_total,
    colors_link_total: snapshot.colors_link_total,
    colors_errors_total: snapshot.colors_errors_total,
  };
}

function createHooksFacade(runtime) {
  const facade = (definition, options) => runtime.hooks.register(definition, options);
  Object.defineProperties(facade, {
    on: { value: runtime.hooks.on.bind(runtime.hooks) },
    once: { value: runtime.hooks.once.bind(runtime.hooks) },
    off: { value: runtime.hooks.off.bind(runtime.hooks) },
    clear: { value: runtime.hooks.clear.bind(runtime.hooks) },
    emit: { value: runtime.hooks.emit.bind(runtime.hooks) },
    emitSync: { value: runtime.hooks.emitSync.bind(runtime.hooks) },
    snapshot: { value: runtime.hooks.snapshot.bind(runtime.hooks) },
    listenerCount: { value: runtime.hooks.listenerCount.bind(runtime.hooks) },
    bus: { value: runtime.hooks },
  });
  return facade;
}

export function createColors(options = {}) {
  const runtime = new ColorsRuntime(options);
  const profile = runtime.config.get('profile');
  let formatter = null;

  const styleEnv = {
    getLevel: (forcedLevel) => {
      if (forcedLevel === 0 || forcedLevel === 1 || forcedLevel === 2 || forcedLevel === 3) return forcedLevel;
      return runtime.capability.level();
    },
    sanitize: (value) => runtime.security.sanitizeText(value),
    strip: (value) => runtime.security.strip(value),
    parseColor: (value) => parse.parseColor(value, { strict: profile !== 'compat' }),
    degradeFG: degrade.sgrForFG,
    degradeBG: degrade.sgrForBG,
    hooks: runtime.hooks,
    metrics: runtime.metrics,
    legacyMetrics: runtime.metrics,
    optimizePipelines: runtime.config.get('optimizePipelines') === true,
    dynamicStyleCacheSize: runtime.config.get('cache.dynamicStyles', 256),
    errorPolicy: profile === 'compat' ? 'return-input' : 'throw',
    format: (format, ...args) => formatter
      ? formatter.format(format, ...args)
      : renderFormatWithBaseStack([], format, args, {
          forceLevel: runtime.capability.level(),
          stream: runtime.config.get('stream'),
        }),
    formatWith: (formatOptions, format, ...args) => formatter
      ? formatter.formatWith(formatOptions || {}, format, ...args)
      : renderFormatWithBaseStack([], format, args, {
          forceLevel: formatOptions?.forceLevel ?? runtime.capability.level(),
          stream: formatOptions?.stream || runtime.config.get('stream'),
        }),
    parseFormat: (format, formatOptions) => formatter?.parse(format, formatOptions),
    isStyledText: (value) => runtime.isStyledText(value),
    renderStyled: (value, renderOptions) => runtime.render(value, renderOptions),
    compileRootStyle: (style, compileOptions) => runtime.compileStyle(style, compileOptions),
  };

  const Colors = createStyleRoot(styleEnv);
  runtime.bindRoot(Colors, styleEnv);
  formatter = new Formatter(runtime);

  defineValue(Colors, 'strip', (value) => {
    const input = String(value ?? '');
    const output = runtime.security.strip(input);
    runtime.metrics.recordStrip(Buffer.byteLength(input));
    return output;
  });
  defineValue(Colors, 'sanitize', (value, sanitizeOptions) => runtime.security.sanitizeText(value, sanitizeOptions));
  defineValue(Colors, 'visibleLength', (value, visibleOptions) => {
    const columns = width.visibleLength(value, visibleOptions);
    runtime.metrics.recordVisibleLength(columns);
    return columns;
  });
  defineValue(Colors, 'lineWidth', width.lineWidth);
  defineValue(Colors, 'maxLineWidth', width.maxLineWidth);
  defineValue(Colors, 'textHeight', width.textHeight);
  defineValue(Colors, 'sliceVisible', width.sliceVisible);
  defineValue(Colors, 'sliceAnsi', width.sliceAnsi || width.sliceVisible);
  defineValue(Colors, 'truncate', width.truncate);
  defineValue(Colors, 'padEndVisible', padEndVisible);
  defineValue(Colors, 'padStartVisible', padStartVisible);
  defineValue(Colors, 'wrap', width.wrap);
  defineValue(Colors, 'segmentGraphemes', width.segmentGraphemes);

  defineValue(Colors, 'link', (text, url, linkOptions = {}) => runtime.link(text, url, linkOptions));

  const format = (fmt, ...args) => formatter.format(fmt, ...args);
  Object.defineProperty(format, 'with', { enumerable: true, value: (options, fmt, ...args) => formatter.formatWith(options || {}, fmt, ...args) });
  Object.defineProperty(format, 'parse', { enumerable: true, value: (fmt, options) => formatter.parse(fmt, options) });
  defineValue(Colors, 'format', format);

  defineValue(Colors, 'tag', (strings, ...values) => {
    let output = '';
    for (let index = 0; index < strings.length; index++) {
      output += strings[index];
      if (index < values.length) output += runtime.security.sanitizeText(values[index]);
    }
    return output;
  });

  defineValue(Colors, 'gradient', (stops, gradientOptions = {}) => runtime.gradient(stops, gradientOptions));

  // Preserve the historical lightweight theme() helper. Enterprise themes use
  // defineTheme()/useTheme()/role() and never alter this return contract.
  defineValue(Colors, 'theme', (definitions) => {
    const output = Object.create(null);
    for (const [name, value] of Object.entries(definitions || {})) {
      if (typeof value === 'function') output[name] = value;
    }
    return Object.freeze(output);
  });

  defineValue(Colors, 'parse', (value, parseOptions = {}) => parse.parseColor(value, {
    strict: parseOptions.strict ?? profile !== 'compat',
  }));
  defineValue(Colors, 'to', conv.to);
  defineValue(Colors, 'mix', (a, b, t) => conv.mix(
    typeof a === 'string' ? styleEnv.parseColor(a) : a,
    typeof b === 'string' ? styleEnv.parseColor(b) : b,
    t,
  ));
  defineValue(Colors, 'contrast', (a, b) => conv.contrast(
    typeof a === 'string' ? styleEnv.parseColor(a) : a,
    typeof b === 'string' ? styleEnv.parseColor(b) : b,
  ));
  defineValue(Colors, 'chooseOn', (background, chooseOptions) => conv.chooseOn(
    typeof background === 'string' ? styleEnv.parseColor(background) : background,
    chooseOptions,
  ));

  defineValue(Colors, 'use', (plugin, pluginOptions) => runtime.plugins.use(plugin, pluginOptions));
  defineValue(Colors, 'useAsync', (plugin, pluginOptions) => runtime.plugins.useAsync(plugin, pluginOptions));
  defineValue(Colors, 'hooks', createHooksFacade(runtime));

  defineValue(Colors, 'stats', () => legacyStats(runtime.metrics));
  defineValue(Colors, 'metrics', () => runtime.metrics.snapshot());
  defineValue(Colors, 'resetMetrics', () => runtime.metrics.reset());
  defineValue(Colors, 'prometheus', (metricOptions) => runtime.metrics.prometheus(metricOptions));
  defineValue(Colors, 'health', () => runtime.health());
  defineValue(Colors, 'doctor', () => runtime.doctor());
  defineValue(Colors, 'capabilities', (stream) => runtime.capabilities(stream));

  defineValue(Colors, 'explain', (input) => {
    if (typeof input === 'function' && input.__rnc?.pipeline) {
      return {
        type: 'style',
        level: runtime.capability.level(),
        ops: input.__rnc.pipeline.map((operation) => operation.describe()),
      };
    }
    if (runtime.isStyledText(input)) {
      return {
        type: 'styled-text',
        level: runtime.capability.level(),
        targets: ['ansi', 'plain', 'html', 'tokens'],
        tokens: runtime.render(input, { target: 'tokens' }),
      };
    }
    return {
      type: 'string',
      level: runtime.capability.level(),
      ...runtime.security.inspect(input),
    };
  });

  defineValue(Colors, 'inline', Inline);
  defineValue(Colors, 'colorFunctions', Inline.fns);
  defineValue(Colors, 'fns', Inline.fns);
  defineValue(Colors, 'inlineFormat', Inline.format);
  defineValue(Colors, 'formatter', formatter, { enumerable: false });
  defineValue(Colors, 'formatAdvanced', (template, ...args) => runtime.format(template, ...args));

  // Isolated instances and scoped configuration.
  defineValue(Colors, 'create', (overrides = {}) => createColors(runtime.config.with(overrides)));
  defineValue(Colors, 'for', (stream, overrides = {}) => createColors(runtime.config.with({ ...overrides, stream })));
  defineValue(Colors, 'withLevel', (colorLevel, overrides = {}) => createColors(runtime.config.with({ ...overrides, forcedLevel: colorLevel })));
  defineValue(Colors, 'configure', (overrides = {}) => createColors(runtime.config.with(overrides)));
  defineGetter(Colors, 'profile', () => runtime.config.get('profile'));

  // Safe structured text and multi-target rendering.
  defineValue(Colors, 'fragment', (...values) => runtime.fragment(...values));
  defineValue(Colors, 'text', (value) => runtime.text(value));
  defineValue(Colors, 'trustedAnsi', (value, metadata) => runtime.security.trustedAnsi(value, metadata));
  defineValue(Colors, 'render', (value, renderOptions) => runtime.render(value, renderOptions));
  defineValue(Colors, 'plain', (value, renderOptions = {}) => runtime.render(value, { ...renderOptions, target: 'plain' }));
  defineValue(Colors, 'html', (value, renderOptions = {}) => runtime.render(value, { ...renderOptions, target: 'html' }));
  defineValue(Colors, 'tokens', (value, renderOptions = {}) => runtime.render(value, { ...renderOptions, target: 'tokens' }));

  // Fluent style composition and semantic themes.
  defineValue(Colors, 'compileStyle', (style, compileOptions) => runtime.compileStyle(style, compileOptions));
  defineValue(Colors, 'compose', (...styles) => runtime.compose(...styles));
  defineValue(Colors, 'alias', (name, style) => runtime.alias(name, style));
  defineValue(Colors, 'when', (condition, style) => condition ? runtime.resolveStyle(style) : Colors);
  defineValue(Colors, 'unless', (condition, style) => condition ? Colors : runtime.resolveStyle(style));
  defineValue(Colors, 'role', (name) => runtime.role(name));
  defineValue(Colors, 'defineTheme', (name, definitions, themeOptions) => runtime.themes.define(name, definitions, themeOptions));
  defineValue(Colors, 'extendTheme', (name, parent, definitions, themeOptions = {}) => runtime.themes.define(name, definitions, { ...themeOptions, extends: parent }));
  defineValue(Colors, 'useTheme', (name) => { runtime.themes.use(name); return Colors; });
  defineValue(Colors, 'themesList', () => runtime.themes.list());
  defineValue(Colors, 'validateTheme', (name) => runtime.themes.validate(name));

  // Production terminal runtime. Old spinner/progressBar/dashboard methods are
  // intentionally left to the legacy surface below.
  defineValue(Colors, 'terminal', (streamOrOptions, terminalOptions) => runtime.terminal(streamOrOptions, terminalOptions));
  defineValue(Colors, 'progress', (progressOptions) => runtime.terminal().progress(progressOptions));
  defineValue(Colors, 'createSpinner', (spinnerOptions) => runtime.terminal().spinner(spinnerOptions));
  defineValue(Colors, 'table', (rows, tableOptions) => runtime.terminal().table(rows, tableOptions));
  defineValue(Colors, 'box', (value, boxOptions) => runtime.terminal().box(value, boxOptions));
  defineValue(Colors, 'createDashboard', (dashboardOptions) => runtime.terminal().dashboard(dashboardOptions));

  defineValue(Colors, 'registerRenderer', (name, renderer) => runtime.registerRenderer(name, renderer));
  defineValue(Colors, 'dataSources', runtime.dataSources);
  defineValue(Colors, 'dispose', () => runtime.close());
  defineValue(Colors, 'snapshot', () => runtime.snapshot());

  defineValue(Colors, 'runtime', runtime, { enumerable: false });
  defineValue(Colors, 'StyledText', StyledText, { enumerable: false });
  defineValue(Colors, 'legacy', originalObject, { enumerable: false });

  if (runtime.config.get('legacy') !== false) attachLegacySurface(Colors, originalObject, runtime);

  defineValue(Colors, 'compatibility', {
    capture: () => runtime.compatibility.capture(Colors),
    compare: (baseline) => runtime.compatibility.compare(Colors, baseline),
  }, { enumerable: false });

  if (typeof Symbol.dispose === 'symbol') {
    Object.defineProperty(Colors, Symbol.dispose, {
      enumerable: false,
      configurable: false,
      value: () => { void runtime.close(); },
    });
  }
  if (typeof Symbol.asyncDispose === 'symbol') {
    Object.defineProperty(Colors, Symbol.asyncDispose, {
      enumerable: false,
      configurable: false,
      value: () => runtime.close(),
    });
  }

  return Colors;
}

export default createColors;
