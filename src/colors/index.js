'use strict';

import { createColors } from './src/foundation/createColors.js';

const Colors = createColors();
const STREAM_LEVELS = new WeakMap();

function streamFrom(options) {
  if (options && typeof options.write === 'function') return options;
  return options?.stream || Colors.runtime.config.get('stream') || process.stdout;
}

function detectColorLevel(options = {}) {
  const stream = streamFrom(options);
  if (stream && STREAM_LEVELS.has(stream)) return STREAM_LEVELS.get(stream);
  return Colors.runtime.capability.detect(stream);
}

function level(options = {}) {
  return detectColorLevel(options);
}

function setColorLevel(value, options = {}) {
  const colorLevel = Number(value);
  const stream = streamFrom(options);
  if (!Number.isInteger(colorLevel) || colorLevel < 0 || colorLevel > 3) {
    return detectColorLevel({ stream });
  }
  if (stream && (typeof stream === 'object' || typeof stream === 'function')) {
    STREAM_LEVELS.set(stream, colorLevel);
  }
  if (stream === Colors.runtime.config.get('stream')) Colors.runtime.capability.setLevel(colorLevel);
  return colorLevel;
}

function supportsHyperlinks(stream = Colors.runtime.config.get('stream')) {
  return Colors.runtime.capability.supportsHyperlinks(stream);
}

export default Colors;
export {
  Colors,
  createColors,
  level,
  detectColorLevel,
  setColorLevel,
  supportsHyperlinks,
};

export { ColorsRuntime } from './src/foundation/ColorsRuntime.js';
export { ColorsConfiguration, COLORS_DEFAULTS } from './src/foundation/ColorsConfiguration.js';
export { CompatibilityRegistry } from './src/foundation/CompatibilityRegistry.js';
export { ColorsServiceProvider } from './src/foundation/ColorsServiceProvider.js';
export { createColorsFrameworkCommands } from './src/console/frameworkCommands.js';
export * from './src/foundation/errors.js';

export { ColorCapability } from './src/capability/ColorCapability.js';
export { TerminalProfile } from './src/capability/TerminalProfile.js';

export { StyledText, isStyledText, fragment } from './src/text/StyledText.js';
export { TerminalSecurityPolicy, TrustedAnsi, scanTerminalSequences } from './src/security/TerminalSecurityPolicy.js';
export { Formatter } from './src/core/text/Formatter.js';
export * from './src/core/ansi/AnsiParser.js';
export * from './src/core/unicode/TerminalWidth.js';

export * from './src/terminal/index.js';
export * from './src/components/index.js';
export * from './src/renderers/index.js';
export { HookBus } from './src/plugins/HookBus.js';
export { PluginManager } from './src/plugins/PluginManager.js';
export { ThemeRegistry } from './src/themes/ThemeRegistry.js';
export { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from './src/themes/SemanticPalette.js';
export { ColorsMetrics } from './src/observability/ColorsMetrics.js';
export { ColorsHealth } from './src/observability/ColorsHealth.js';
export { formatPrometheus } from './src/observability/PrometheusFormatter.js';
export * from './src/data-sources/index.js';

export * from './src/testing/index.js';
export * from './src/integrations/index.js';
