'use strict';

import { format as utilFormat } from 'node:util';
import { StyledText } from '../../text/StyledText.js';
import { segmentGraphemes } from '../unicode/TerminalWidth.js';

const EFFECTS = new Set(['reset', 'bold', 'dim', 'italic', 'underline', 'blink', 'strikethrough', 'inverse', 'hidden', 'overline']);
const COLORS = new Set(['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'gray', 'grey']);

function findClosing(input, start) {
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let index = start; index < input.length; index++) {
    const character = input[index];
    if (escaped) { escaped = false; continue; }
    if (character === '\\') { escaped = true; continue; }
    if (quote) { if (character === quote) quote = null; continue; }
    if (character === '"' || character === "'") { quote = character; continue; }
    if (character === '{') depth++;
    else if (character === '}') {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function tokenizeTopLevel(value) {
  const input = String(value ?? '');
  const tokens = [];
  let start = -1;
  let quote = null;
  let escaped = false;
  let braceDepth = 0;
  let parenDepth = 0;

  const push = (end) => {
    if (start < 0) return;
    tokens.push({ value: input.slice(start, end), start, end });
    start = -1;
  };

  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    if (escaped) { escaped = false; if (start < 0) start = index - 1; continue; }
    if (character === '\\') { escaped = true; if (start < 0) start = index; continue; }
    if (quote) {
      if (character === quote) quote = null;
      if (start < 0) start = index;
      continue;
    }
    if (character === '"' || character === "'") { quote = character; if (start < 0) start = index; continue; }
    if (character === '{') braceDepth++;
    else if (character === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (character === '(') parenDepth++;
    else if (character === ')') parenDepth = Math.max(0, parenDepth - 1);

    if (/\s/.test(character) && braceDepth === 0 && parenDepth === 0) {
      push(index);
      continue;
    }
    if (start < 0) start = index;
  }
  push(input.length);
  return tokens;
}

function unquote(value) {
  const input = String(value ?? '').trim();
  if (input.length >= 2 && ((input[0] === '"' && input.at(-1) === '"') || (input[0] === "'" && input.at(-1) === "'"))) {
    return input.slice(1, -1).replace(/\\([\\'"{}])/g, '$1');
  }
  return input;
}

function parseDynamic(token) {
  let match = /^(fg|bg|role|link|gradient|bgGradient|on)(?:=|:)(.+)$/i.exec(token);
  if (!match) match = /^(fg|bg|role|link|gradient|bgGradient|on)\((.*)\)$/i.exec(token);
  if (!match) return null;
  return { kind: match[1], value: unquote(match[2]) };
}

function isStyleToken(token, runtime) {
  if (EFFECTS.has(token) || COLORS.has(token) || /^bg[A-Z]/.test(token)) return true;
  if (parseDynamic(token)) return true;
  if (runtime?.hasStyleToken?.(token) === true) return true;
  try {
    const parsed = runtime?.root?.parse?.(token, { strict: true });
    return !!parsed;
  } catch {
    return false;
  }
}

function escapePlaceholderValue(value, runtime) {
  if (typeof value !== 'string') return value;
  // Values are data, not formatter syntax. Escape braces after terminal sanitization.
  const safe = runtime?.security?.sanitizeText?.(value) ?? value;
  return safe.replace(/([{}])/g, '$1$1');
}

function formatArguments(template, args, runtime) {
  if (!args.length) return String(template ?? '');
  return utilFormat(String(template ?? ''), ...args.map((value) => escapePlaceholderValue(value, runtime)));
}

export class Formatter {
  constructor(runtime) {
    this.runtime = runtime;
  }

  format(template, ...args) {
    return this.formatWith({}, template, ...args);
  }

  formatWith(options = {}, template, ...args) {
    const source = formatArguments(template, args, this.runtime);
    const styled = this.parse(source, options);
    return this.runtime.render(styled, {
      target: options.target || 'ansi',
      forceLevel: options.forceLevel,
      level: options.level,
      stream: options.stream,
      hyperlinks: options.hyperlinks,
    });
  }

  parse(value, options = {}) {
    return this._parse(String(value ?? ''), options);
  }

  render(value, options = {}) {
    return this.formatWith(options, value);
  }

  _parse(input, options) {
    const parts = [];
    let cursor = 0;
    let plainStart = 0;

    const pushPlain = (end) => {
      if (end > plainStart) parts.push(input.slice(plainStart, end).replaceAll('{{', '{').replaceAll('}}', '}'));
    };

    while (cursor < input.length) {
      if (input[cursor] === '{' && input[cursor + 1] === '{') { cursor += 2; continue; }
      if (input[cursor] !== '{') { cursor++; continue; }

      const end = findClosing(input, cursor);
      if (end === -1) break;
      pushPlain(cursor);
      const inner = input.slice(cursor + 1, end);
      parts.push(this._segment(inner, options));
      cursor = end + 1;
      plainStart = cursor;
    }

    pushPlain(input.length);
    return StyledText.fragment(...parts);
  }

  _segment(inner, options) {
    const tokens = tokenizeTopLevel(inner.trim());
    let split = 0;
    while (split < tokens.length && isStyleToken(tokens[split].value, this.runtime)) split++;

    if (split === 0) {
      return StyledText.fragment('{', this._parse(inner, options), '}');
    }

    const styles = [];
    let link = null;
    let gradient = null;
    let backgroundGradient = null;

    for (const tokenRecord of tokens.slice(0, split)) {
      const token = tokenRecord.value;
      const dynamic = parseDynamic(token);
      if (!dynamic) { styles.push(token); continue; }
      const kind = dynamic.kind.toLowerCase();
      if (kind === 'link') link = dynamic.value;
      else if (kind === 'gradient') gradient = dynamic.value.split(',').map(unquote).filter(Boolean);
      else if (kind === 'bggradient') backgroundGradient = dynamic.value.split(',').map(unquote).filter(Boolean);
      else if (kind === 'role') styles.push({ role: dynamic.value });
      else if (kind === 'fg') styles.push({ fg: dynamic.value });
      else if (kind === 'bg' || kind === 'on') styles.push({ bg: dynamic.value });
    }

    const trimmed = inner.trim();
    const contentStart = split < tokens.length ? tokens[split].start : trimmed.length;
    const contentRaw = trimmed.slice(contentStart);
    let content = this._parse(contentRaw, options);

    if (gradient?.length || backgroundGradient?.length) {
      content = this._gradient(content, gradient, backgroundGradient);
    }

    if (styles.length) {
      const style = this.runtime.compose(styles);
      content = content.style(style);
    }
    if (link) content = content.link(link);
    return content;
  }

  _gradient(content, foregroundStops, backgroundStops) {
    // Keep gradient output target-neutral by styling individual graphemes.
    const plain = content.plain();
    const graphemes = segmentGraphemes(plain);
    if (!graphemes.length) return content;
    const interpolate = (stops, index) => {
      if (!stops?.length) return null;
      if (stops.length === 1) return stops[0];
      const ratio = index / Math.max(1, graphemes.length - 1);
      const scaled = ratio * (stops.length - 1);
      const left = Math.min(stops.length - 2, Math.floor(scaled));
      return this.runtime.root.mix(stops[left], stops[left + 1], scaled - left, 'oklch');
    };
    return StyledText.fragment(...graphemes.map((grapheme, index) => {
      const specs = [];
      const fg = interpolate(foregroundStops, index);
      const bg = interpolate(backgroundStops, index);
      if (fg) specs.push({ fg });
      if (bg) specs.push({ bg });
      return specs.length ? StyledText.text(grapheme).style(this.runtime.compose(specs)) : grapheme;
    }));
  }
}

export default Formatter;
