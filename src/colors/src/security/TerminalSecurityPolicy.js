'use strict';

import { Buffer } from 'node:buffer';
import { tokenizeAnsi } from '../core/ansi/AnsiParser.js';
import { SecurityRejectedError } from '../foundation/errors.js';

const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const BIDI_TEST = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const C0_EXCEPT_LAYOUT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const ALL_CONTROL_EXCEPT_TAB_LF = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
const DANGEROUS_SCHEME = /^(?:javascript|data|vbscript|file|filesystem|blob):/i;

function byteLength(value) {
  const input = String(value ?? '');
  return /^[\x00-\x7f]*$/.test(input) ? input.length : Buffer.byteLength(input, 'utf8');
}

function containsEscape(value) {
  return String(value ?? '').includes('\x1b');
}


function decodeUntilStable(value, maxPasses = 3) {
  let current = String(value ?? '');
  for (let pass = 0; pass < maxPasses; pass++) {
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      current = decoded;
    } catch {
      break;
    }
  }
  return current;
}

function normalizeProtocols(value) {
  if (value == null) return null;
  const list = Array.isArray(value) ? value : String(value).split(',');
  return new Set(list
    .map((entry) => String(entry).trim().toLowerCase())
    .filter(Boolean)
    .map((entry) => entry.endsWith(':') ? entry : `${entry}:`));
}

export function scanTerminalSequences(value, options = {}) {
  const input = String(value ?? '');
  const tokens = tokenizeAnsi(input, options);
  const sequences = [];
  let text = '';

  for (const token of tokens) {
    if (token.type === 'text') {
      text += token.value;
      continue;
    }
    sequences.push({
      kind: token.kind,
      type: token.type,
      index: token.start,
      length: token.end - token.start,
      params: token.params || undefined,
    });
  }

  return { text, sequences, tokens };
}

export class TrustedAnsi {
  constructor(value, metadata = null) {
    Object.defineProperty(this, '__rawnodeTrustedAnsi', { value: true, enumerable: false });
    this.value = String(value ?? '');
    this.metadata = metadata && typeof metadata === 'object' ? Object.freeze({ ...metadata }) : null;
    Object.freeze(this);
  }

  toString() { return this.value; }
  [Symbol.toPrimitive]() { return this.value; }
}

export class TerminalSecurityPolicy {
  constructor(options = {}, metrics = null) {
    this.mode = options.mode || options.profile || 'compat';
    this.profile = this.mode;
    this.maxTextBytes = Math.max(1, Number(options.maxTextBytes ?? 8 * 1024 * 1024));
    this.maxUrlBytes = Math.max(1, Number(options.maxUrlBytes ?? 8 * 1024));
    this.maxEscapeBytes = Math.max(16, Number(options.maxEscapeBytes ?? 64 * 1024));
    this.allowTrustedAnsi = options.allowTrustedAnsi !== false;
    this.allowRelativeLinks = options.allowRelativeLinks !== false;
    this.allowFragments = options.allowFragments !== false;
    this.allowBidiControls = options.allowBidiControls === true || options.blockBidiControls === false || options.blockBidi === false;
    this.allowedLinkProtocols = normalizeProtocols(options.allowedLinkProtocols ?? options.allowedSchemes);
    this.metrics = metrics || options.metrics || null;
  }

  clone(overrides = {}) {
    return new TerminalSecurityPolicy({
      mode: this.mode,
      maxTextBytes: this.maxTextBytes,
      maxUrlBytes: this.maxUrlBytes,
      maxEscapeBytes: this.maxEscapeBytes,
      allowTrustedAnsi: this.allowTrustedAnsi,
      allowRelativeLinks: this.allowRelativeLinks,
      allowFragments: this.allowFragments,
      allowBidiControls: this.allowBidiControls,
      allowedLinkProtocols: this.allowedLinkProtocols ? Array.from(this.allowedLinkProtocols) : null,
      metrics: this.metrics,
      ...overrides,
    });
  }

  trustedAnsi(value, metadata = null) {
    return new TrustedAnsi(value, metadata);
  }

  trusted(value, metadata = null) {
    return this.trustedAnsi(value, metadata);
  }

  isTrustedAnsi(value) {
    return value instanceof TrustedAnsi;
  }

  strip(value) {
    return this.stripEscapes(value, { controls: true });
  }

  stripEscapes(value, options = {}) {
    const input = String(value ?? '');
    if (!containsEscape(input)) {
      return options.controls === false ? input : input.replace(ALL_CONTROL_EXCEPT_TAB_LF, '');
    }
    const tokens = tokenizeAnsi(input, { maxEscapeBytes: this.maxEscapeBytes });
    let removed = 0;
    const output = [];

    for (const token of tokens) {
      if (token.type === 'text') output.push(token.value);
      else if (token.type === 'control' && options.controls === false) output.push(token.value);
      else removed += Math.max(0, Number(token.end) - Number(token.start)) || token.value.length;
    }

    if (removed) this.metrics?.increment?.('security_removed_escape_bytes_total', removed);
    return output.join('');
  }

  sanitize(value, options = {}) {
    return this.sanitizeText(value, options);
  }

  sanitizeText(value, options = {}) {
    if (value instanceof TrustedAnsi && this.allowTrustedAnsi && options.trusted !== false) return value.value;

    const input = String(value ?? '');
    const maxTextBytes = Math.max(1, Number(options.maxTextBytes ?? this.maxTextBytes));
    const bytes = byteLength(input);
    if (bytes > maxTextBytes) {
      const error = new SecurityRejectedError('Text exceeds the configured terminal safety limit.', {
        details: { bytes, maxBytes: maxTextBytes },
      });
      this.metrics?.recordError?.(error, 'security.text');
      throw error;
    }

    const mode = options.mode || options.profile || this.mode;

    // The overwhelmingly common path is already-safe plain text. Avoid the ANSI
    // tokenizer and replacement allocations while preserving every policy rule.
    const hasEscape = containsEscape(input);
    const hasBidi = !this.allowBidiControls && BIDI_TEST.test(input);
    const hasUnsafeControls = mode === 'strict'
      ? ALL_CONTROL_EXCEPT_TAB_LF.test(input) || input.includes('\r')
      : mode === 'safe'
        ? C0_EXCEPT_LAYOUT.test(input)
        : false;
    // Reset stateful RegExp lastIndex defensively even though these expressions
    // are non-global tests in current builds.
    ALL_CONTROL_EXCEPT_TAB_LF.lastIndex = 0;
    C0_EXCEPT_LAYOUT.lastIndex = 0;
    BIDI_TEST.lastIndex = 0;
    if (!hasEscape && !hasBidi && !hasUnsafeControls) return input;

    let output = this.stripEscapes(input, { controls: mode === 'compat' ? false : true });
    if (mode === 'safe') output = output.replace(C0_EXCEPT_LAYOUT, '');
    if (mode === 'strict') output = output.replace(ALL_CONTROL_EXCEPT_TAB_LF, '').replace(/\r/g, '');
    if ((mode === 'safe' || mode === 'strict') && !this.allowBidiControls) output = output.replace(BIDI, '');

    const removed = input.length - output.length;
    if (removed > 0) this.metrics?.increment?.('security_removed_chars_total', removed, { mode });
    if (options.reject === true && removed > 0) {
      throw new SecurityRejectedError('Unsafe terminal content was rejected.', { details: { removed, mode } });
    }
    return output;
  }

  sanitizeUrl(value, options = {}) {
    let url = this.stripEscapes(value, { controls: true })
      .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
      .replace(BIDI, '')
      .trim();
    const maxUrlBytes = Math.max(1, Number(options.maxUrlBytes ?? this.maxUrlBytes));
    if (byteLength(url) > maxUrlBytes) {
      if (options.throw === true) throw new SecurityRejectedError('Hyperlink URL exceeds the configured safety limit.');
      return options.fallback ?? null;
    }
    if (!url) return options.fallback ?? null;
    if (url.startsWith('#')) return this.allowFragments ? url : (options.fallback ?? null);
    if (/^(?:\/|\.\/|\.\.\/)/.test(url)) return this.allowRelativeLinks ? url : (options.fallback ?? null);
    if (this.mode === 'compat') return url;

    // Compare a repeatedly decoded, whitespace-compacted form so encoded or
    // control-obfuscated dangerous schemes cannot be reinterpreted by a
    // terminal emulator after this policy has accepted them.
    const decoded = decodeUntilStable(url).replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');
    if (DANGEROUS_SCHEME.test(decoded)) {
      this.metrics?.increment?.('security_rejected_urls_total', 1, { reason: 'scheme' });
      return options.fallback ?? null;
    }

    if (!this.allowedLinkProtocols) return url;

    try {
      const parsed = new URL(url, 'https://rawnode.invalid');
      if (parsed.origin === 'https://rawnode.invalid' && !/^[a-z][a-z0-9+.-]*:/i.test(url)) {
        return this.allowRelativeLinks ? url : (options.fallback ?? null);
      }
      const allowed = this.allowedLinkProtocols.has(parsed.protocol.toLowerCase());
      if (!allowed) this.metrics?.increment?.('security_rejected_urls_total', 1, { reason: 'protocol' });
      return allowed ? url : (options.fallback ?? null);
    } catch {
      this.metrics?.increment?.('security_rejected_urls_total', 1, { reason: 'invalid' });
      return options.fallback ?? null;
    }
  }

  hyperlink(text, url, enabled = true, options = {}) {
    const safeText = options.trustedText === true ? String(text ?? '') : this.sanitizeText(text);
    if (enabled !== true) return safeText;
    const safeUrl = this.sanitizeUrl(url, { fallback: null });
    if (!safeUrl) return safeText;
    return `\x1b]8;;${safeUrl}\x07${safeText}\x1b]8;;\x07`;
  }

  inspect(value) {
    const input = String(value ?? '');
    const scan = scanTerminalSequences(input, { maxEscapeBytes: this.maxEscapeBytes });
    const kinds = Object.create(null);
    for (const sequence of scan.sequences) kinds[sequence.kind] = (kinds[sequence.kind] || 0) + 1;
    return {
      mode: this.mode,
      profile: this.mode,
      bytes: byteLength(input),
      escapeBytes: input.length - scan.text.length,
      sequences: kinds,
      containsBidiControls: BIDI_TEST.test(input),
      sanitized: this.sanitizeText(input),
    };
  }

  explain(value) {
    const input = String(value ?? '');
    const scan = scanTerminalSequences(input, { maxEscapeBytes: this.maxEscapeBytes });
    return {
      ...this.inspect(input),
      sequences: scan.sequences,
    };
  }

  report(value) {
    const report = this.inspect(value);
    return {
      ...report,
      inputBytes: report.bytes,
      outputBytes: byteLength(report.sanitized),
      removedCharacters: String(value ?? '').length - report.sanitized.length,
      safe: report.escapeBytes === 0 && !report.containsBidiControls,
    };
  }
}

export default TerminalSecurityPolicy;
