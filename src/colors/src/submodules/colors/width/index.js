'use strict';

import esc from '../esc/index.js';

let SEGMENTER = null;

const SIMPLE_ASCII = /^[\x20-\x7E]*$/;

function hasAnsi(value) {
  return String(value ?? '').includes('\x1b');
}

function asciiWidth(value, options = {}) {
  const source = String(value ?? '');
  const tabWidth = Math.max(1, Number(options.tabWidth ?? options.tabSize ?? 4));
  let total = 0;
  for (let index = 0; index < source.length; index++) {
    const code = source.charCodeAt(index);
    if (code === 9) total += tabWidth;
    else if (code >= 0x20 && code <= 0x7E) total++;
  }
  return total;
}

function getSegmenter(locale = 'en') {
  if (SEGMENTER) return SEGMENTER;
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try { SEGMENTER = new Intl.Segmenter(locale, { granularity: 'grapheme' }); } catch {}
  }
  return SEGMENTER;
}

function segmentGraphemes(value, locale = 'en') {
  const source = String(value ?? '');
  const segmenter = getSegmenter(locale);
  if (!segmenter) return Array.from(source);
  return Array.from(segmenter.segment(source), (part) => part.segment);
}

function isCombining(code) {
  return (code >= 0x0300 && code <= 0x036F) ||
    (code >= 0x1AB0 && code <= 0x1AFF) ||
    (code >= 0x1DC0 && code <= 0x1DFF) ||
    (code >= 0x20D0 && code <= 0x20FF) ||
    (code >= 0xFE20 && code <= 0xFE2F) ||
    (code >= 0xFE00 && code <= 0xFE0F) ||
    (code >= 0xE0100 && code <= 0xE01EF);
}

function isWide(code) {
  return code >= 0x1100 && (
    code <= 0x115F ||
    code === 0x2329 || code === 0x232A ||
    (code >= 0x2E80 && code <= 0x303E) ||
    (code >= 0x3040 && code <= 0xA4CF && code !== 0x303F) ||
    (code >= 0xAC00 && code <= 0xD7A3) ||
    (code >= 0xF900 && code <= 0xFAFF) ||
    (code >= 0xFE10 && code <= 0xFE19) ||
    (code >= 0xFE30 && code <= 0xFE6F) ||
    (code >= 0xFF00 && code <= 0xFF60) ||
    (code >= 0xFFE0 && code <= 0xFFE6) ||
    (code >= 0x1B000 && code <= 0x1B2FF) ||
    (code >= 0x20000 && code <= 0x3FFFD)
  );
}

function isEmojiCodePoint(code) {
  return (code >= 0x1F1E6 && code <= 0x1F1FF) ||
    (code >= 0x1F300 && code <= 0x1FAFF) ||
    (code >= 0x2600 && code <= 0x27BF);
}

function widthOfGrapheme(grapheme, options = {}) {
  const value = String(grapheme ?? '');
  if (!value || value === '\n' || value === '\r') return 0;
  if (value === '\t') return Math.max(1, Number(options.tabWidth || 4));

  const points = Array.from(value, (char) => char.codePointAt(0));
  const first = points[0] || 0;
  if (first === 0 || first < 0x20 || first === 0x7F) return 0;
  if (points.every(isCombining)) return 0;

  const emojiCluster = value.includes('\u200D') || value.includes('\uFE0F') ||
    points.some(isEmojiCodePoint) ||
    (points.length === 2 && points.every((code) => code >= 0x1F1E6 && code <= 0x1F1FF));
  if (emojiCluster) return 2;
  if (isWide(first)) return 2;
  return 1;
}

function lineWidths(value, options = {}) {
  const source = String(value ?? '');
  const clean = options.ansi === false || !hasAnsi(source) ? source : esc.strip(source);
  const lines = clean.split(/\r?\n/);
  return lines.map((line) => {
    if (SIMPLE_ASCII.test(line)) return line.length;
    if (/^[\x09\x20-\x7E]*$/.test(line)) return asciiWidth(line, options);
    let columns = 0;
    for (const grapheme of segmentGraphemes(line, options.locale)) columns += widthOfGrapheme(grapheme, options);
    return columns;
  });
}

function visibleLength(value, options = {}) {
  const source = String(value ?? '');
  if (!source.includes('\n') && !source.includes('\r') && !hasAnsi(source)) {
    if (SIMPLE_ASCII.test(source)) return source.length;
    if (/^[\x09\x20-\x7E]*$/.test(source)) return asciiWidth(source, options);
  }
  return lineWidths(source, options).reduce((sum, columns) => sum + columns, 0);
}

function lineWidth(value, options = {}) {
  const source = String(value ?? '');
  const end = source.search(/[\r\n]/);
  const first = end === -1 ? source : source.slice(0, end);
  if (!hasAnsi(first) && SIMPLE_ASCII.test(first)) return first.length;
  return lineWidths(first, options)[0] || 0;
}

function maxLineWidth(value, options = {}) {
  const widths = lineWidths(value, options);
  let max = 0;
  for (const columns of widths) if (columns > max) max = columns;
  return max;
}

function textHeight(value) {
  const source = String(value ?? '');
  let height = 1;
  for (let index = 0; index < source.length; index++) if (source.charCodeAt(index) === 10) height++;
  return height;
}

function slicePlain(value, startColumns, endColumns, options = {}) {
  const source = String(value ?? '');
  const clean = hasAnsi(source) ? esc.strip(source) : source;
  const start = Math.max(0, Number(startColumns || 0));
  const end = endColumns === undefined ? Infinity : Math.max(start, Number(endColumns));
  if (!clean.includes('\n') && SIMPLE_ASCII.test(clean)) return clean.slice(start, Number.isFinite(end) ? end : undefined);
  let cursor = 0;
  let out = '';
  for (const grapheme of segmentGraphemes(clean, options.locale)) {
    if (grapheme === '\n') break;
    const width = widthOfGrapheme(grapheme, options);
    const next = cursor + width;
    if (next > start && cursor < end && next <= end) out += grapheme;
    cursor = next;
    if (cursor >= end) break;
  }
  return out;
}

function ansiTokenEnd(source, start) {
  if (source.charCodeAt(start) !== 0x1B) return start + 1;
  const next = source.charCodeAt(start + 1);
  let i = start + 2;
  if (next === 0x5B) {
    while (i < source.length) {
      const code = source.charCodeAt(i++);
      if (code >= 0x40 && code <= 0x7E) break;
    }
    return i;
  }
  if (next === 0x5D || next === 0x50 || next === 0x58 || next === 0x5E || next === 0x5F) {
    while (i < source.length) {
      if (source.charCodeAt(i) === 0x07) return i + 1;
      if (source.charCodeAt(i) === 0x1B && source.charCodeAt(i + 1) === 0x5C) return i + 2;
      i++;
    }
    return i;
  }
  return Math.min(source.length, i);
}

function tokenizeAnsi(value) {
  const source = String(value ?? '');
  const tokens = [];
  let text = '';
  const flush = () => {
    if (text) { tokens.push({ type: 'text', value: text }); text = ''; }
  };
  for (let i = 0; i < source.length;) {
    if (source.charCodeAt(i) === 0x1B) {
      flush();
      const end = ansiTokenEnd(source, i);
      tokens.push({ type: 'ansi', value: source.slice(i, end) });
      i = end;
    } else {
      text += source[i++];
    }
  }
  flush();
  return tokens;
}

function sliceAnsi(value, startColumns, endColumns, options = {}) {
  const start = Math.max(0, Number(startColumns || 0));
  const end = endColumns === undefined ? Infinity : Math.max(start, Number(endColumns));
  let cursor = 0;
  let out = '';
  let started = start === 0;
  const activeSgr = [];

  for (const token of tokenizeAnsi(value)) {
    if (token.type === 'ansi') {
      if (/^\x1B\[[0-9;]*m$/.test(token.value)) {
        if (token.value === '\x1B[0m') activeSgr.length = 0;
        else activeSgr.push(token.value);
      }
      if (started && cursor < end) out += token.value;
      continue;
    }

    for (const grapheme of segmentGraphemes(token.value, options.locale)) {
      if (grapheme === '\n') return out + (out ? '\x1B[0m' : '');
      const width = widthOfGrapheme(grapheme, options);
      const next = cursor + width;
      if (!started && next > start) {
        started = true;
        out += activeSgr.join('');
      }
      if (started && cursor >= start && next <= end) out += grapheme;
      cursor = next;
      if (cursor >= end) return out + (out ? '\x1B[0m' : '');
    }
  }
  return out + (out && activeSgr.length ? '\x1B[0m' : '');
}

function sliceVisible(value, columns, options = {}) {
  const cols = Math.max(0, Number(columns || 0));
  return options.preserveAnsi === true ? sliceAnsi(value, 0, cols, options) : slicePlain(value, 0, cols, options);
}

function truncate(value, columns, options = {}) {
  const max = Math.max(0, Number(columns || 0));
  const ellipsis = String(options.ellipsis ?? '…');
  if (maxLineWidth(value, options) <= max) return String(value ?? '');
  const ellipsisWidth = visibleLength(ellipsis, options);
  if (max <= ellipsisWidth) return slicePlain(ellipsis, 0, max, options);
  const bodyWidth = max - ellipsisWidth;
  const body = options.preserveAnsi === true
    ? sliceAnsi(value, 0, bodyWidth, options).replace(/\x1B\[0m$/, '')
    : slicePlain(value, 0, bodyWidth, options);
  return body + ellipsis + (options.preserveAnsi === true ? '\x1B[0m' : '');
}

function wrap(value, columns, options = {}) {
  const width = Math.max(1, Number(columns || 1));
  const clean = options.preserveAnsi ? String(value ?? '') : esc.strip(value);
  const words = clean.split(/(\s+)/);
  const lines = [];
  let line = '';
  let lineColumns = 0;

  for (const word of words) {
    if (word.includes('\n')) {
      const parts = word.split('\n');
      for (let i = 0; i < parts.length; i++) {
        if (parts[i]) { line += parts[i]; lineColumns += visibleLength(parts[i], options); }
        if (i < parts.length - 1) { lines.push(line); line = ''; lineColumns = 0; }
      }
      continue;
    }
    const wordWidth = visibleLength(word, options);
    if (lineColumns > 0 && lineColumns + wordWidth > width && !/^\s+$/.test(word)) {
      lines.push(line.replace(/\s+$/, ''));
      line = '';
      lineColumns = 0;
    }
    if (wordWidth > width && !/^\s+$/.test(word)) {
      let rest = word;
      while (visibleLength(rest, options) > width) {
        const part = sliceVisible(rest, width, options);
        if (line) lines.push(line);
        lines.push(part);
        rest = Array.from(rest).slice(Array.from(part).length).join('');
        line = '';
        lineColumns = 0;
      }
      line += rest;
      lineColumns += visibleLength(rest, options);
    } else {
      line += word;
      lineColumns += wordWidth;
    }
  }
  if (line || !lines.length) lines.push(line.replace(/\s+$/, ''));
  return options.asArray ? lines : lines.join('\n');
}

export {
  visibleLength,
  lineWidth,
  maxLineWidth,
  textHeight,
  sliceVisible,
  sliceAnsi,
  truncate,
  wrap,
  segmentGraphemes,
  widthOfGrapheme,
  tokenizeAnsi,
};

export default {
  visibleLength, lineWidth, maxLineWidth, textHeight, sliceVisible, sliceAnsi,
  truncate, wrap, segmentGraphemes, widthOfGrapheme, tokenizeAnsi,
};
