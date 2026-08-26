'use strict';

import { format as utilFormat } from 'node:util';
import fns from './fns.js';

const RESET = '\x1B[0m';
const STYLES = Object.freeze({
  reset: [0, 0], bold: [1, 22], dim: [2, 22], italic: [3, 23], underline: [4, 24],
  blink: [5, 25], inverse: [7, 27], hidden: [8, 28], strikethrough: [9, 29], overline: [53, 55],
  black: [30, 39], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39],
  magenta: [35, 39], cyan: [36, 39], white: [37, 39], gray: [90, 39], grey: [90, 39],
  bgBlack: [40, 49], bgRed: [41, 49], bgGreen: [42, 49], bgYellow: [43, 49], bgBlue: [44, 49],
  bgMagenta: [45, 49], bgCyan: [46, 49], bgWhite: [47, 49], bgGray: [100, 49], bgGrey: [100, 49],
});

let SEGMENTER = null;
const BUILDER_CACHE = new Map();

function detectLevel(stream = process.stdout) {
  if (process.env.NO_COLOR !== undefined) return 0;
  if (process.env.FORCE_COLOR !== undefined) {
    const raw = String(process.env.FORCE_COLOR).trim().toLowerCase();
    if (raw === '0' || raw === 'false') return 0;
    const n = Number(raw);
    return Number.isInteger(n) ? Math.max(0, Math.min(3, n)) : 1;
  }
  if (stream?.isTTY !== true) return 0;
  if (typeof stream.getColorDepth === 'function') {
    try {
      const depth = stream.getColorDepth();
      if (depth >= 24) return 3;
      if (depth >= 8) return 2;
      if (depth >= 4) return 1;
    } catch {}
  }
  return 1;
}

function splitGraphemes(value) {
  const source = String(value ?? '');
  if (!SEGMENTER && typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try { SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); } catch {}
  }
  return SEGMENTER ? Array.from(SEGMENTER.segment(source), (part) => part.segment) : Array.from(source);
}

function openColor(color, level, background = false) {
  if (level === 0) return { open: '', close: '' };
  try {
    const parsed = fns.parse(color);
    const r = Math.round(parsed.r * 255);
    const g = Math.round(parsed.g * 255);
    const b = Math.round(parsed.b * 255);
    const prefix = background ? 48 : 38;
    const close = background ? '\x1B[49m' : '\x1B[39m';
    if (level === 3) return { open: `\x1B[${prefix};2;${r};${g};${b}m`, close };
    if (level === 2) return { open: `\x1B[${prefix};5;${fns.nearestAnsi256(parsed).index}m`, close };
    const index = fns.nearestAnsi16(parsed).index;
    const code = background
      ? (index < 8 ? 40 + index : 100 + index - 8)
      : (index < 8 ? 30 + index : 90 + index - 8);
    return { open: `\x1B[${code}m`, close };
  } catch {
    return { open: '', close: '' };
  }
}

function stackSequences(stack, level, noFinalReset = false) {
  let open = '';
  let close = noFinalReset ? '' : RESET;
  for (const style of stack) {
    if (style.type === 'sgr') {
      open += `\x1B[${style.open}m`;
      close = `\x1B[${style.close}m` + close;
    } else if (style.type === 'fg' || style.type === 'bg') {
      const sequence = openColor(style.color, level, style.type === 'bg');
      open += sequence.open;
      close = sequence.close + close;
    }
  }
  return { open, close };
}

function applyStack(stack, text, options = {}) {
  const level = options.forceLevel ?? detectLevel(options.stream || process.stdout);
  if (level === 0 || !stack.length) return String(text ?? '');
  const { open, close } = stackSequences(stack, level, options.noFinalReset === true);
  return open + String(text ?? '') + close;
}

function tokenize(value) {
  const source = String(value ?? '');
  const tokens = [];
  let buffer = '';
  let quote = null;
  let escaped = false;
  for (const char of source) {
    if (escaped) { buffer += char; escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (quote) {
      if (char === quote) quote = null;
      else buffer += char;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (/\s/.test(char)) {
      if (buffer) { tokens.push(buffer); buffer = ''; }
    } else buffer += char;
  }
  if (buffer) tokens.push(buffer);
  return tokens;
}

function dynamicToken(token) {
  let match = /^(fg|bg)(?::|\()(.+?)(?:\))?$/.exec(token);
  if (match) return { type: match[1], color: match[2] };
  match = /^(gradient|bgGradient)(?::|\()(.+?)(?:\))?$/.exec(token);
  if (match) return { type: match[1], colors: match[2].split(',').map((item) => item.trim()).filter(Boolean) };
  return null;
}

function isColor(value) {
  try { fns.parse(value); return true; } catch { return false; }
}

function isStyleToken(token) {
  return Boolean(STYLES[token] || dynamicToken(token) || isColor(token));
}

function buildStack(tokens) {
  const stack = [];
  let gradient = null;
  let bgGradient = null;
  for (const token of tokens) {
    if (STYLES[token]) {
      stack.push({ type: 'sgr', open: STYLES[token][0], close: STYLES[token][1] });
      continue;
    }
    const dynamic = dynamicToken(token);
    if (dynamic?.type === 'fg' || dynamic?.type === 'bg') stack.push(dynamic);
    else if (dynamic?.type === 'gradient') gradient = dynamic.colors;
    else if (dynamic?.type === 'bgGradient') bgGradient = dynamic.colors;
    else if (isColor(token)) stack.push({ type: 'fg', color: token });
  }
  return { stack, gradient, bgGradient };
}

function interpolateStops(stops, t) {
  if (!stops.length) return fns.parse('#ffffff');
  if (stops.length === 1) return fns.parse(stops[0]);
  const scaled = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(scaled));
  return fns.mix(stops[index], stops[index + 1], scaled - index, 'lch');
}

function renderGradient(text, colors, level, background = false) {
  const graphemes = splitGraphemes(text);
  if (!graphemes.length) return '';
  let out = '';
  for (let i = 0; i < graphemes.length; i++) {
    const color = interpolateStops(colors, i / Math.max(1, graphemes.length - 1));
    const sequence = openColor(color, level, background);
    out += sequence.open + graphemes[i] + sequence.close;
  }
  return out;
}

function placeholderCount(value) {
  const matches = String(value).match(/%(?:[sdifjoOc%])/g) || [];
  return matches.filter((token) => token !== '%%').length;
}

function consumeFormat(value, args, state) {
  const count = placeholderCount(value);
  if (!count) return value;
  const slice = args.slice(state.index, state.index + count);
  state.index += count;
  return utilFormat(value, ...slice);
}

function findClosingBrace(source, start) {
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = start; i < source.length; i++) {
    const char = source[i];
    if (escaped) { escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (quote) { if (char === quote) quote = null; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '{') depth++;
    else if (char === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function renderSegment(tokens, content, level) {
  const { stack, gradient, bgGradient } = buildStack(tokens);
  let rendered = content;
  if (gradient) rendered = renderGradient(rendered, gradient, level, false);
  if (bgGradient) rendered = renderGradient(rendered, bgGradient, level, true);
  return applyStack(stack, rendered, { forceLevel: level, noFinalReset: Boolean(gradient || bgGradient) });
}

function renderFormatWithBaseStack(baseStack, format, args, options = {}) {
  const source = String(format ?? '');
  const level = options.forceLevel ?? detectLevel(options.stream || process.stdout);
  const state = { index: 0 };
  let out = '';

  for (let i = 0; i < source.length;) {
    if (source[i] === '{' && source[i + 1] === '{') { out += '{'; i += 2; continue; }
    if (source[i] === '}' && source[i + 1] === '}') { out += '}'; i += 2; continue; }
    if (source[i] !== '{') {
      const next = source.indexOf('{', i);
      const plain = source.slice(i, next === -1 ? source.length : next);
      out += consumeFormat(plain, args, state);
      i = next === -1 ? source.length : next;
      continue;
    }

    const end = findClosingBrace(source, i);
    if (end === -1) { out += source[i++]; continue; }
    const inner = source.slice(i + 1, end).trim();
    const tokens = tokenize(inner);
    let split = 0;
    while (split < tokens.length && isStyleToken(tokens[split])) split++;
    const styleTokens = tokens.slice(0, split);
    const content = consumeFormat(tokens.slice(split).join(' '), args, state);
    out += styleTokens.length ? renderSegment(styleTokens, content, level) : consumeFormat(inner, args, state);
    i = end + 1;
  }

  if (state.index < args.length) out = utilFormat(out, ...args.slice(state.index));
  return baseStack.length ? applyStack(baseStack, out, { forceLevel: level }) : out;
}

function stackKey(stack) {
  return stack.map((item) => item.type === 'sgr' ? `s:${item.open}:${item.close}` : `${item.type}:${item.color}`).join('|');
}

function createChainableAPI(stack = []) {
  const key = stackKey(stack);
  if (BUILDER_CACHE.has(key)) return BUILDER_CACHE.get(key);

  const fn = (text, options) => applyStack(stack, text, options);
  const proxy = new Proxy(fn, {
    get(target, prop, receiver) {
      if (prop === '__rnc') return Object.freeze({ stack });
      if (prop === 'format') return (format, ...args) => renderFormatWithBaseStack(stack, format, args);
      if (prop === 'fns' || prop === 'colorFunctions') return fns;
      if (prop === 'isStyleToken') return isStyleToken;
      if (prop === 'fg') return (color) => createChainableAPI([...stack, { type: 'fg', color }]);
      if (prop === 'bg') return (color) => createChainableAPI([...stack, { type: 'bg', color }]);
      if (prop in STYLES) return createChainableAPI([...stack, { type: 'sgr', open: STYLES[prop][0], close: STYLES[prop][1] }]);
      if (prop in fns) return fns[prop];
      return Reflect.get(target, prop, receiver);
    },
    apply(_target, _thisArg, argList) {
      return applyStack(stack, argList[0], argList[1]);
    },
  });
  BUILDER_CACHE.set(key, proxy);
  return proxy;
}

const rawnode = createChainableAPI();

export {
  fns,
  fns as colorFunctions,
  detectLevel,
  isStyleToken,
  renderFormatWithBaseStack,
  createChainableAPI,
};
export default rawnode;
