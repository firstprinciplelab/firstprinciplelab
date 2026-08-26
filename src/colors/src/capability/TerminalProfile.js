'use strict';

function isStreamLike(value) {
  return Boolean(value && typeof value === 'object' && typeof value.write === 'function');
}

function finiteDimension(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : fallback;
}

/**
 * Mutable snapshot of one terminal stream.
 *
 * The constructor accepts the modern options bag and the historical
 * `(stream, detector)` pair. Explicit overrides remain stable across refreshes;
 * detected values are recalculated whenever the stream or environment changes.
 */
export class TerminalProfile {
  constructor(options = {}, detector = null) {
    const normalized = isStreamLike(options)
      ? { stream: options, detector }
      : (options && typeof options === 'object' ? options : {});

    this.stream = normalized.stream || process.stdout;
    this.detector = normalized.detector || null;
    this.env = normalized.env || this.detector?.env || process.env;

    this._explicit = Object.freeze({
      colorLevel: normalized.colorLevel !== undefined,
      hyperlinks: normalized.hyperlinks !== undefined,
      unicode: normalized.unicode !== undefined,
      columns: normalized.columns !== undefined,
      rows: normalized.rows !== undefined,
    });
    this._overrides = {
      colorLevel: normalized.colorLevel,
      hyperlinks: normalized.hyperlinks,
      unicode: normalized.unicode,
      columns: normalized.columns,
      rows: normalized.rows,
    };

    this.isTTY = false;
    this.colorLevel = 0;
    this.hyperlinks = false;
    this.columns = 80;
    this.rows = 24;
    this.unicode = true;
    this.ci = false;
    this.term = '';
    this.termProgram = '';
    this.platform = process.platform;

    this.refresh();
  }

  refresh(stream = this.stream) {
    if (stream) this.stream = stream;
    const activeStream = this.stream;
    const env = this.env || process.env;

    this.isTTY = activeStream?.isTTY === true;
    this.colorLevel = this._explicit.colorLevel
      ? this._overrides.colorLevel
      : (this.detector?.level?.(activeStream) ?? this.colorLevel ?? 0);
    this.hyperlinks = this._explicit.hyperlinks
      ? this._overrides.hyperlinks
      : (this.detector?.supportsHyperlinks?.(activeStream) ?? false);
    this.unicode = this._explicit.unicode
      ? this._overrides.unicode
      : (this.detector?.supportsUnicode?.(activeStream) ?? env.TERM !== 'dumb');

    this.columns = finiteDimension(
      this._explicit.columns ? this._overrides.columns : activeStream?.columns,
      finiteDimension(this.columns, 80),
    );
    this.rows = finiteDimension(
      this._explicit.rows ? this._overrides.rows : activeStream?.rows,
      finiteDimension(this.rows, 24),
    );

    this.ci = env.CI === 'true' || env.CI === '1';
    this.term = env.TERM || '';
    this.termProgram = env.TERM_PROGRAM || '';
    this.platform = process.platform;
    return this;
  }

  snapshot() {
    return {
      isTTY: this.isTTY,
      colorLevel: this.colorLevel,
      hyperlinks: this.hyperlinks,
      columns: this.columns,
      rows: this.rows,
      unicode: this.unicode,
      ci: this.ci,
      term: this.term,
      termProgram: this.termProgram,
      platform: this.platform,
    };
  }
}

export default TerminalProfile;
