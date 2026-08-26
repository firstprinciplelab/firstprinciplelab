'use strict';

const ESC = 0x1b;
const BEL = 0x07;

function isCsiFinal(code) {
  return code >= 0x40 && code <= 0x7e;
}

function isIntermediate(code) {
  return code >= 0x20 && code <= 0x2f;
}

function toSgrNumber(value) {
  if (value === '') return 0;
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

/**
 * Parse both classic semicolon SGR parameters and ISO-8613 colon color forms.
 * Examples:
 *   38;2;255;0;0
 *   38:2::255:0:0
 *   38:5:196
 */
export function parseSgrParameters(value) {
  const source = String(value ?? '');
  if (!source) return [0];
  const output = [];

  for (const part of source.split(';')) {
    if (!part.includes(':')) {
      output.push(toSgrNumber(part));
      continue;
    }

    const fields = part.split(':');
    const code = toSgrNumber(fields[0]);
    const mode = toSgrNumber(fields[1]);

    if ((code === 38 || code === 48 || code === 58) && mode === 2 && fields.length >= 5) {
      const rgb = fields.slice(-3).map(toSgrNumber);
      output.push(code, 2, ...rgb);
      continue;
    }

    if ((code === 38 || code === 48 || code === 58) && mode === 5 && fields.length >= 3) {
      output.push(code, 5, toSgrNumber(fields.at(-1)));
      continue;
    }

    output.push(...fields.map(toSgrNumber));
  }

  return output.length ? output : [0];
}

function parseCsi(input, start) {
  let i = start + 2;
  while (i < input.length) {
    const code = input.charCodeAt(i);
    if (isCsiFinal(code)) {
      const value = input.slice(start, i + 1);
      return {
        token: {
          type: 'escape',
          kind: value.endsWith('m') ? 'SGR' : 'CSI',
          value,
          params: value.endsWith('m') ? parseSgrParameters(value.slice(2, -1)) : null,
          start,
          end: i + 1,
        },
        next: i + 1,
      };
    }
    if (code < 0x20 && !isIntermediate(code)) break;
    i += 1;
  }
  return {
    token: { type: 'escape', kind: 'CSI_TRUNCATED', value: input.slice(start, i), start, end: i },
    next: Math.max(i, start + 1),
  };
}

function parseStringEscape(input, start, kind) {
  let i = start + 2;
  while (i < input.length) {
    const code = input.charCodeAt(i);
    if (code === BEL) {
      i += 1;
      return { token: { type: 'escape', kind, value: input.slice(start, i), start, end: i }, next: i };
    }
    if (code === ESC && input.charCodeAt(i + 1) === 0x5c) {
      i += 2;
      return { token: { type: 'escape', kind, value: input.slice(start, i), start, end: i }, next: i };
    }
    i += 1;
  }
  return {
    token: { type: 'escape', kind: `${kind}_TRUNCATED`, value: input.slice(start), start, end: input.length },
    next: input.length,
  };
}

function parseEsc(input, start) {
  const nextCode = input.charCodeAt(start + 1);
  if (nextCode === 0x5b) return parseCsi(input, start); // [
  if (nextCode === 0x5d) return parseStringEscape(input, start, 'OSC'); // ]
  if (nextCode === 0x50) return parseStringEscape(input, start, 'DCS'); // P
  if (nextCode === 0x58) return parseStringEscape(input, start, 'SOS'); // X
  if (nextCode === 0x5e) return parseStringEscape(input, start, 'PM'); // ^
  if (nextCode === 0x5f) return parseStringEscape(input, start, 'APC'); // _
  const end = Math.min(input.length, start + 2);
  return { token: { type: 'escape', kind: 'ESC', value: input.slice(start, end), start, end }, next: end };
}

export function tokenizeAnsi(value, options = {}) {
  const input = String(value ?? '');
  const tokens = [];
  let textStart = 0;
  let i = 0;
  const maxEscapeBytes = Math.max(16, Number(options.maxEscapeBytes ?? 64 * 1024));

  const pushText = (end) => {
    if (end > textStart) {
      tokens.push({ type: 'text', kind: 'TEXT', value: input.slice(textStart, end), start: textStart, end });
    }
  };

  while (i < input.length) {
    const code = input.charCodeAt(i);
    if (code === ESC) {
      pushText(i);
      const parsed = parseEsc(input, i);
      if (parsed.token.value.length > maxEscapeBytes) {
        parsed.token.kind = 'ESCAPE_OVERSIZED';
        parsed.token.value = parsed.token.value.slice(0, maxEscapeBytes);
      }
      tokens.push(parsed.token);
      i = parsed.next;
      textStart = i;
      continue;
    }
    if (code >= 0x80 && code <= 0x9f) {
      pushText(i);
      tokens.push({ type: 'control', kind: 'C1', value: input[i], code, start: i, end: i + 1 });
      i += 1;
      textStart = i;
      continue;
    }
    i += 1;
  }
  pushText(input.length);
  return tokens;
}

export function stripAnsi(value, options = {}) {
  const keepControls = options.keepControls === true;
  return tokenizeAnsi(value, options)
    .filter((token) => token.type === 'text' || (keepControls && token.type === 'control'))
    .map((token) => token.value)
    .join('');
}

export function explainAnsi(value, options = {}) {
  return tokenizeAnsi(value, options)
    .filter((token) => token.type !== 'text')
    .map((token) => ({
      kind: token.kind,
      index: token.start,
      length: token.end - token.start,
      preview: token.value.length > 32 ? `${token.value.slice(0, 32)}…` : token.value,
      params: token.params || undefined,
    }));
}

function colorGroupLength(codes, index) {
  const code = codes[index];
  if (code !== 38 && code !== 48 && code !== 58) return 1;
  const mode = codes[index + 1];
  if (mode === 2) return Math.min(5, codes.length - index);
  if (mode === 5) return Math.min(3, codes.length - index);
  return 1;
}

export function splitSgrGroups(codes = []) {
  const source = Array.isArray(codes) ? codes : [];
  const groups = [];
  for (let index = 0; index < source.length;) {
    const size = colorGroupLength(source, index);
    groups.push(source.slice(index, index + size));
    index += size;
  }
  return groups;
}

function first(group) {
  const value = Number(group?.[0]);
  return Number.isFinite(value) ? value : 0;
}

function groupCategory(group) {
  const code = first(group);
  if (code === 38 || (code >= 30 && code <= 37) || (code >= 90 && code <= 97)) return 'fg';
  if (code === 48 || (code >= 40 && code <= 47) || (code >= 100 && code <= 107)) return 'bg';
  if (code === 58) return 'underline-color';
  if (code === 5 || code === 6) return 'blink';
  if (code >= 10 && code <= 19) return 'font';
  if (code === 51 || code === 52) return 'frame';
  if (code >= 60 && code <= 64) return 'ideogram';
  return `code:${code}`;
}

function removeCodes(groups, codes) {
  const blocked = new Set(codes);
  return groups.filter((group) => !blocked.has(first(group)));
}

function removeCategory(groups, category) {
  return groups.filter((group) => groupCategory(group) !== category);
}

function hasSameGroup(groups, candidate) {
  return groups.some((group) => group.length === candidate.length && group.every((value, index) => value === candidate[index]));
}

/**
 * Update an active SGR state while keeping extended color groups atomic.
 * The legacy state shape (`{ codes: number[] }`) is retained.
 */
export function updateSgrState(state, params = []) {
  const next = state || { codes: [] };
  let groups = splitSgrGroups(next.codes || []);
  const incoming = splitSgrGroups(params.length ? params : [0]);

  for (const rawGroup of incoming) {
    const group = rawGroup.map((value) => Number.isFinite(Number(value)) ? Number(value) : 0);
    const code = first(group);

    if (code === 0) { groups = []; continue; }
    if (code === 22) { groups = removeCodes(groups, [1, 2]); continue; }
    if (code === 23) { groups = removeCodes(groups, [3]); continue; }
    if (code === 24) { groups = removeCodes(groups, [4, 21]); continue; }
    if (code === 25) { groups = removeCodes(groups, [5, 6]); continue; }
    if (code === 27) { groups = removeCodes(groups, [7]); continue; }
    if (code === 28) { groups = removeCodes(groups, [8]); continue; }
    if (code === 29) { groups = removeCodes(groups, [9]); continue; }
    if (code === 39) { groups = removeCategory(groups, 'fg'); continue; }
    if (code === 49) { groups = removeCategory(groups, 'bg'); continue; }
    if (code === 54) { groups = removeCategory(groups, 'frame'); continue; }
    if (code === 55) { groups = removeCodes(groups, [53]); continue; }
    if (code === 59) { groups = removeCategory(groups, 'underline-color'); continue; }
    if (code === 65) { groups = removeCategory(groups, 'ideogram'); continue; }

    const category = groupCategory(group);
    if (['fg', 'bg', 'underline-color', 'blink', 'font', 'frame', 'ideogram'].includes(category)) {
      groups = removeCategory(groups, category);
    } else {
      groups = groups.filter((entry) => first(entry) !== code);
    }
    if (!hasSameGroup(groups, group)) groups.push(group);
  }

  next.codes = groups.flat();
  return next;
}

export function sgrOpen(state) {
  return state?.codes?.length ? `\x1b[${state.codes.join(';')}m` : '';
}

export default {
  tokenizeAnsi,
  stripAnsi,
  explainAnsi,
  parseSgrParameters,
  splitSgrGroups,
  updateSgrState,
  sgrOpen,
};
