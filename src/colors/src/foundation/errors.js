'use strict';

export class ColorsError extends Error {
  constructor(message, options = {}) {
    super(String(message || 'RawNode Colors error'), { cause: options.cause });
    this.name = this.constructor.name;
    this.code = options.code || 'COLORS_ERROR';
    this.details = options.details && typeof options.details === 'object'
      ? Object.freeze({ ...options.details })
      : null;
  }

  toJSON() {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      details: this.details,
    };
  }
}

export class InvalidColorError extends ColorsError {
  constructor(value, options = {}) {
    super(`Invalid color value: ${String(value)}`, {
      ...options,
      code: 'COLORS_INVALID_COLOR',
      details: { value: String(value), ...(options.details || {}) },
    });
  }
}


export class ColorParseError extends InvalidColorError {
  constructor(message = 'Unable to parse color.', options = {}) {
    const value = options?.details?.input ?? options?.value ?? message;
    super(value, { ...options, code: 'COLORS_INVALID_COLOR' });
    this.message = String(message);
  }
}

export class InvalidThemeError extends ColorsError {
  constructor(message, options = {}) {
    super(message || 'Invalid theme definition.', { ...options, code: 'COLORS_INVALID_THEME' });
  }
}

export class PluginConflictError extends ColorsError {
  constructor(name, options = {}) {
    super(`Plugin already registered: ${String(name)}`, {
      ...options,
      code: 'COLORS_PLUGIN_CONFLICT',
      details: { name: String(name), ...(options.details || {}) },
    });
  }
}

export class TerminalUnavailableError extends ColorsError {
  constructor(message = 'A terminal is not available for this operation.', options = {}) {
    super(message, { ...options, code: 'COLORS_TERMINAL_UNAVAILABLE' });
  }
}

export class SecurityRejectedError extends ColorsError {
  constructor(message = 'Terminal content was rejected by the active security policy.', options = {}) {
    super(message, { ...options, code: 'COLORS_SECURITY_REJECTED' });
  }
}

export class LayoutOverflowError extends ColorsError {
  constructor(message = 'Terminal layout exceeds its configured limits.', options = {}) {
    super(message, { ...options, code: 'COLORS_LAYOUT_OVERFLOW' });
  }
}

export class BackpressureOverflowError extends ColorsError {
  constructor(message = 'Terminal output queue exceeded its configured capacity.', options = {}) {
    super(message, { ...options, code: 'COLORS_BACKPRESSURE_OVERFLOW' });
  }
}

export class ComponentDisposedError extends ColorsError {
  constructor(message = 'The terminal component has already been disposed.', options = {}) {
    super(message, { ...options, code: 'COLORS_COMPONENT_DISPOSED' });
  }
}

export class ColorsConfigurationError extends ColorsError {
  constructor(message = 'Invalid RawNode Colors configuration.', options = {}) {
    super(message, { code: 'COLORS_CONFIGURATION_ERROR', ...options });
  }
}

export class ColorsPluginError extends ColorsError {
  constructor(message = 'RawNode Colors plugin error.', options = {}) {
    super(message, { code: 'COLORS_PLUGIN_ERROR', ...options });
  }
}

export class TerminalBackpressureError extends BackpressureOverflowError {}

export class ColorsDisposedError extends ColorsError {
  constructor(message = 'The RawNode Colors runtime has been disposed.', options = {}) {
    super(message, { ...options, code: 'COLORS_DISPOSED' });
  }
}
