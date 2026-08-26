'use strict';

import { tokenizeAnsi, updateSgrState, sgrOpen } from '../ansi/AnsiParser.js';

const SEGMENTERS = new Map();
const CACHE_LIMIT = 512;
const GRAPHEME_CACHE = new Map();

function segmenter(locale) {
  if (typeof Intl?.Segmenter !== 'function') return null;
  const key = String(locale || 'en');
  if (!SEGMENTERS.has(key)) SEGMENTERS.set(key, new Intl.Segmenter(key, { granularity: 'grapheme' }));
  return SEGMENTERS.get(key);
}

function cacheSet(map, key, value) {
  if (map.size >= CACHE_LIMIT) map.delete(map.keys().next().value);
  map.set(key, value);
}

export function segmentGraphemes(value, options = {}) {
  const input = String(value ?? '');
  const locale = options.locale || 'en';
  const cacheKey = `${locale}\0${input}`;
  if (input.length <= 256 && GRAPHEME_CACHE.has(cacheKey)) return GRAPHEME_CACHE.get(cacheKey).slice();
  const seg = segmenter(locale);
  const output = seg ? Array.from(seg.segment(input), (part) => part.segment) : Array.from(input);
  if (input.length <= 256) cacheSet(GRAPHEME_CACHE, cacheKey, output);
  return output.slice();
}

function isCombining(cp) {
  return (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x1ab0 && cp <= 0x1aff) ||
    (cp >= 0x1dc0 && cp <= 0x1dff) || (cp >= 0x20d0 && cp <= 0x20ff) ||
    (cp >= 0xfe20 && cp <= 0xfe2f);
}

function isWide(cp) {
  return cp >= 0x1100 && (
    cp <= 0x115f || cp === 0x2329 || cp === 0x232a ||
    (cp >= 0x2e80 && cp <= 0x303e) || (cp >= 0x3040 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) || (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff) || (cp >= 0x20000 && cp <= 0x3fffd)
  );
}

function isEmojiCluster(grapheme) {
  return /\p{Extended_Pictographic}/u.test(grapheme) || /\p{Regional_Indicator}{2}/u.test(grapheme) || /[0-9#*]\ufe0f?\u20e3/u.test(grapheme);
}

export function widthOfGrapheme(grapheme, options = {}) {
  const value = String(grapheme || '');
  if (!value) return 0;
  if (value === '\n' || value === '\r') return 0;
  if (value === '\t') return Math.max(1, Number(options.tabSize ?? 4));
  const cp = value.codePointAt(0) || 0;
  if (cp === 0 || cp < 0x20 || (cp >= 0x7f && cp < 0xa0) || isCombining(cp)) return 0;
  if (isEmojiCluster(value) || isWide(cp)) return 2;
  return 1;
}

export function visibleLength(value, options = {}) {
  let total = 0;
  for (const token of tokenizeAnsi(value)) {
    if (token.type !== 'text') continue;
    for (const grapheme of segmentGraphemes(token.value, options)) total += widthOfGrapheme(grapheme, options);
  }
  return total;
}

export function lineWidth(value, options = {}) {
  const text = tokenizeAnsi(value).filter((token) => token.type === 'text').map((token) => token.value).join('');
  const line = text.split(/\r?\n/, 1)[0];
  return segmentGraphemes(line, options).reduce((sum, grapheme) => sum + widthOfGrapheme(grapheme, options), 0);
}

export function maxLineWidth(value, options = {}) {
  const text = tokenizeAnsi(value).filter((token) => token.type === 'text').map((token) => token.value).join('');
  return Math.max(0, ...text.split(/\r?\n/).map((line) => segmentGraphemes(line, options).reduce((sum, g) => sum + widthOfGrapheme(g, options), 0)));
}

export function textHeight(value) {
  return String(value ?? '').split(/\r?\n/).length;
}

export function sliceVisible(value, startOrEnd, maybeEnd, options = {}) {
  // Overloads:
  //   sliceVisible(value, end, options?)
  //   sliceVisible(value, start, end, options?)
  if (maybeEnd && typeof maybeEnd === 'object' && !Array.isArray(maybeEnd)) {
    options = maybeEnd;
    maybeEnd = undefined;
  }
  const start = maybeEnd === undefined ? 0 : Math.max(0, Number(startOrEnd) || 0);
  const end = maybeEnd === undefined ? Math.max(0, Number(startOrEnd) || 0) : Math.max(start, Number(maybeEnd) || 0);
  const tokens = tokenizeAnsi(value);
  const state = { codes: [] };
  let column = 0;
  let output = '';
  let opened = false;
  let active = false;

  for (const token of tokens) {
    if (token.kind === 'SGR') {
      updateSgrState(state, token.params || []);
      if (opened) output += token.value;
      active = state.codes.length > 0;
      continue;
    }
    if (token.type !== 'text') {
      if (opened && options.preserveNonSgr === true) output += token.value;
      continue;
    }
    for (const grapheme of segmentGraphemes(token.value, options)) {
      const width = widthOfGrapheme(grapheme, options);
      const next = column + width;
      if (next <= start) { column = next; continue; }
      if (column >= end || next > end) {
        if (opened && active) output += '\x1b[0m';
        return output;
      }
      if (!opened) {
        output += sgrOpen(state);
        opened = true;
      }
      output += grapheme;
      column = next;
    }
  }
  if (opened && active) output += '\x1b[0m';
  return output;
}

export function truncate(value, columns, options = {}) {
  const max = Math.max(0, Number(columns) || 0);
  if (visibleLength(value, options) <= max) return String(value ?? '');
  const ellipsis = String(options.ellipsis ?? '…');
  const ellipsisWidth = visibleLength(ellipsis, options);
  if (ellipsisWidth >= max) return sliceVisible(ellipsis, max, options);
  return sliceVisible(value, max - ellipsisWidth, options) + ellipsis;
}

function fillToVisibleWidth(fill, columns, options = {}) {
  const needed = Math.max(0, Number(columns) || 0);
  if (needed === 0) return '';
  const source = String(fill ?? ' ') || ' ';
  const sourceWidth = Math.max(1, visibleLength(source, options));
  const repeated = source.repeat(Math.ceil(needed / sourceWidth) + 1);
  const sliced = sliceVisible(repeated, needed, { ...options, preserveNonSgr: true });
  const actual = visibleLength(sliced, options);
  return actual < needed ? sliced + ' '.repeat(needed - actual) : sliced;
}

export function padEndVisible(value, columns, fill = ' ', options = {}) {
  const target = Math.max(0, Number(columns) || 0);
  const current = visibleLength(value, options);
  if (current >= target) return String(value ?? '');
  return String(value ?? '') + fillToVisibleWidth(fill, target - current, options);
}

export function padStartVisible(value, columns, fill = ' ', options = {}) {
  const target = Math.max(0, Number(columns) || 0);
  const current = visibleLength(value, options);
  if (current >= target) return String(value ?? '');
  return fillToVisibleWidth(fill, target - current, options) + String(value ?? '');
}

function splitAnsiLines(value, options = {}) {
  const lines = [];
  const state = { codes: [] };
  let current = '';

  const finishLine = () => {
    if (state.codes.length) current += '\x1b[0m';
    lines.push(current);
    current = sgrOpen(state);
  };

  for (const token of tokenizeAnsi(value)) {
    if (token.kind === 'SGR') {
      updateSgrState(state, token.params || []);
      current += token.value;
      continue;
    }

    if (token.type !== 'text') {
      if (options.preserveNonSgr === true) current += token.value;
      continue;
    }

    const parts = token.value.split(/\r?\n/);
    for (let index = 0; index < parts.length; index++) {
      current += parts[index];
      if (index < parts.length - 1) finishLine();
    }
  }

  if (state.codes.length) current += '\x1b[0m';
  lines.push(current);
  return lines;
}

function visibleText(value) {
  return tokenizeAnsi(value)
    .filter((token) => token.type === 'text')
    .map((token) => token.value)
    .join('');
}

function leadingWhitespaceColumns(value, options = {}) {
  let columns = 0;
  for (const grapheme of segmentGraphemes(visibleText(value), options)) {
    if (!/^\s+$/u.test(grapheme)) break;
    columns += widthOfGrapheme(grapheme, options);
  }
  return columns;
}

function breakColumn(value, max, options = {}) {
  let columns = 0;
  let lastWhitespaceStart = -1;
  let consumed = false;

  for (const grapheme of segmentGraphemes(visibleText(value), options)) {
    const width = widthOfGrapheme(grapheme, options);
    const next = columns + width;

    if (next > max) {
      if (!consumed) return Math.max(1, next);
      break;
    }

    consumed = true;
    if (/^\s+$/u.test(grapheme)) lastWhitespaceStart = columns;
    columns = next;
  }

  if (columns <= max && columns === visibleLength(value, options)) return columns;
  return lastWhitespaceStart > 0 ? lastWhitespaceStart : Math.max(1, columns);
}

function wrapAnsiLine(value, max, options = {}) {
  const output = [];
  let rest = String(value ?? '');

  while (visibleLength(rest, options) > max) {
    const total = visibleLength(rest, options);
    const boundary = Math.min(total, breakColumn(rest, max, options));
    let piece = sliceVisible(rest, 0, boundary, options);
    let remaining = sliceVisible(rest, boundary, total, options);

    const skip = leadingWhitespaceColumns(remaining, options);
    if (skip > 0) {
      const remainingWidth = visibleLength(remaining, options);
      remaining = sliceVisible(remaining, skip, remainingWidth, options);
    }

    // A malformed or control-only input must never create an infinite loop.
    if (!piece && remaining === rest) {
      piece = rest;
      remaining = '';
    }

    output.push(piece);
    rest = remaining;
  }

  if (rest || output.length === 0) output.push(rest);
  return output;
}

/**
 * Wrap ANSI-styled text without splitting grapheme clusters or leaking SGR
 * state across lines. The managed API returns an array so layout components
 * can position each line without reparsing a joined string.
 */
export function wrap(value, columns, options = {}) {
  const max = Math.max(1, Number(columns) || 1);
  const output = [];

  for (const line of splitAnsiLines(value, options)) {
    output.push(...wrapAnsiLine(line, max, options));
  }

  return output.length ? output : [''];
}

export default {
  segmentGraphemes,
  widthOfGrapheme,
  visibleLength,
  lineWidth,
  maxLineWidth,
  textHeight,
  sliceVisible,
  truncate,
  padEndVisible,
  padStartVisible,
  wrap,
};
