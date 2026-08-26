import type { RawNodeColors, ColorsOptions } from './index.js';

export {
  ColorsRuntime,
  ColorsConfiguration,
  COLORS_DEFAULTS,
  ColorsServiceProvider,
  CompatibilityRegistry,
} from './index.js';
export {
  ColorsError,
  InvalidColorError,
  ColorParseError,
  InvalidThemeError,
  PluginConflictError,
  TerminalUnavailableError,
  SecurityRejectedError,
  LayoutOverflowError,
  BackpressureOverflowError,
  ComponentDisposedError,
  ColorsConfigurationError,
  ColorsPluginError,
  TerminalBackpressureError,
  ColorsDisposedError,
} from './index.js';

export function createColors(options?: ColorsOptions): RawNodeColors;
