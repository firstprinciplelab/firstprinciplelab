'use strict';

const ANSI = /[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d\/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001A\u001C-\u001F\u007F-\u009F]/g;

export class TerminalCapabilities {
  constructor(stream = process.stdout, options = {}) {
    this.stream = stream;
    this.isTTY = options.isTTY ?? stream?.isTTY === true;
    this.columns = Math.max(20, Number(options.columns || stream?.columns) || 80);
    this.rows = Math.max(5, Number(options.rows || stream?.rows) || 24);
    this.colorLevel = resolveColorLevel(stream, options);
    this.unicode = options.unicode !== false;
    this.hyperlinks = options.hyperlinks === true;
    Object.freeze(this);
  }
}

export function resolveColorLevel(stream = process.stdout, options = {}) {
  if (options.color === false || process.env.NO_COLOR != null) return 0;
  if (options.color === true) return Number(options.colorLevel ?? 1);
  if (process.env.FORCE_COLOR != null) {
    const value = Number(process.env.FORCE_COLOR);
    return Number.isInteger(value) ? Math.max(0, Math.min(3, value)) : 1;
  }
  if (!stream?.isTTY || process.env.TERM === 'dumb') return 0;
  if (process.env.COLORTERM === 'truecolor' || /24bit|truecolor/i.test(process.env.COLORTERM || '')) return 3;
  if (/256color/i.test(process.env.TERM || '')) return 2;
  return 1;
}

export function stripAnsi(value) { return String(value ?? '').replace(ANSI, ''); }
export function sanitizeTerminal(value) { return String(value ?? '').replace(CONTROL, ''); }

export function visibleLength(value) {
  const input = stripAnsi(value);
  let width = 0;
  const segmenter = typeof Intl?.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const segments = segmenter ? Array.from(segmenter.segment(input), (entry) => entry.segment) : Array.from(input);
  for (const grapheme of segments) width += graphemeWidth(grapheme);
  return width;
}

function graphemeWidth(value) {
  if (!value) return 0;
  if (/^[\u0000-\u001F\u007F]$/.test(value)) return 0;
  if (/^\p{Mark}+$/u.test(value)) return 0;
  if (/\p{Extended_Pictographic}/u.test(value)) return 2;
  const code = value.codePointAt(0);
  return isWide(code) ? 2 : 1;
}

function isWide(code) {
  return code >= 0x1100 && (
    code <= 0x115f || code === 0x2329 || code === 0x232a ||
    (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe19) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  );
}

export function padEndVisible(value, width, fill = ' ') {
  const input = String(value ?? '');
  const missing = Math.max(0, width - visibleLength(input));
  return input + fill.repeat(missing);
}

export default TerminalCapabilities;
