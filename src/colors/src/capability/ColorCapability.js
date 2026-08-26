'use strict';

function normalizeLevel(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : undefined;
}

function forceColorFromEnv(env) {
  if (!env || env.FORCE_COLOR === undefined) return undefined;
  const raw = String(env.FORCE_COLOR).trim().toLowerCase();
  if (raw === '' || raw === 'true' || raw === 'yes' || raw === 'on') return 1;
  if (raw === 'false' || raw === 'no' || raw === 'off') return 0;
  return normalizeLevel(raw) ?? 1;
}

function ciLevel(env) {
  if (!env) return undefined;
  if (env.GITHUB_ACTIONS === 'true' || env.CI === 'true' || env.CI === '1') return 1;
  if (env.GITLAB_CI === 'true' || env.BUILDKITE === 'true' || env.TEAMCITY_VERSION) return 2;
  return undefined;
}

export class ColorCapability {
  constructor(options = {}) {
    this.stream = options.stream || process.stdout;
    this.env = options.env || process.env;
    this._override = normalizeLevel(options.forcedLevel);
  }

  setLevel(level) {
    const normalized = normalizeLevel(level);
    if (normalized === undefined) return this.level();
    this._override = normalized;
    return normalized;
  }

  clearLevel() {
    this._override = undefined;
    return this.level();
  }

  detect(stream = this.stream) {
    const env = this.env;

    // Keep the historical RawNode precedence: NO_COLOR wins unless an instance
    // explicitly overrides the level.
    if (this._override !== undefined) return this._override;
    if (env?.NO_COLOR !== undefined) return 0;

    const forced = forceColorFromEnv(env);
    if (forced !== undefined) return forced;

    if (stream?.isTTY === true) {
      if (typeof stream.getColorDepth === 'function') {
        try {
          const depth = stream.getColorDepth(env);
          if (depth >= 24) return 3;
          if (depth >= 8) return 2;
          if (depth >= 4) return 1;
        } catch {}
      }

      const term = String(env?.TERM || '').toLowerCase();
      const colorTerm = String(env?.COLORTERM || '').toLowerCase();
      const program = String(env?.TERM_PROGRAM || '');

      if (colorTerm === 'truecolor' || colorTerm === '24bit') return 3;
      if (term.includes('direct') || term.includes('truecolor')) return 3;
      if (term.includes('256color')) return 2;
      if (env?.WT_SESSION || String(env?.ConEmuANSI || '').toUpperCase() === 'ON') return 3;
      if (['iTerm.app', 'WezTerm', 'Hyper', 'vscode'].includes(program)) return 3;
      return 1;
    }

    return ciLevel(env) ?? 0;
  }

  level(stream = this.stream) {
    return this.detect(stream);
  }

  supportsHyperlinks(stream = this.stream) {
    if (this.level(stream) === 0) return false;
    const env = this.env || {};
    const program = String(env.TERM_PROGRAM || '');
    if (['iTerm.app', 'WezTerm', 'Hyper', 'vscode'].includes(program)) return true;
    if (env.WT_SESSION || env.DOMTERM || env.KONSOLE_VERSION) return true;
    if (env.VTE_VERSION) {
      const version = Number.parseInt(env.VTE_VERSION, 10);
      if (Number.isFinite(version) && version >= 5000) return true;
    }
    return false;
  }

  supportsUnicode(stream = this.stream) {
    if (process.platform !== 'win32') return true;
    const env = this.env || {};
    return Boolean(env.WT_SESSION || env.TERM_PROGRAM || env.ConEmuANSI === 'ON' || stream?.isTTY);
  }

  snapshot(stream = this.stream) {
    return {
      level: this.level(stream),
      hyperlinks: this.supportsHyperlinks(stream),
      unicode: this.supportsUnicode(stream),
      isTTY: stream?.isTTY === true,
      colorDepth: typeof stream?.getColorDepth === 'function' ? (() => {
        try { return stream.getColorDepth(this.env); } catch { return null; }
      })() : null,
      columns: Number.isFinite(stream?.columns) ? stream.columns : null,
      rows: Number.isFinite(stream?.rows) ? stream.rows : null,
    };
  }
}

export default ColorCapability;
