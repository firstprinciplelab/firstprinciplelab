'use strict';

// src/view/markdown/index.js

import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, resolve, sep } from 'node:path';

import { escape } from '../runtime/escape.js';
import { RawNodeCache } from '../../cache/index.js';
import { registerViewCache } from '../fs/loader.js';
import { defaultViewSecurityPolicy } from '../security/ViewSecurityPolicy.js';

const MARKDOWN_EXT = '.md';
const MARKDOWN_SOURCE_CACHE = new RawNodeCache({
  maxItems: 500,
  stdTTL: 0,
  useBuffer: false,
});

registerViewCache(MARKDOWN_SOURCE_CACHE);

const __RN_MD_ROOT_CACHE = new Map();

function __rn_hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function __resolvedRoot(rootDir) {
  const key = String(rootDir ?? '');
  let out = __RN_MD_ROOT_CACHE.get(key);

  if (!out) {
    out = resolve(key);
    __RN_MD_ROOT_CACHE.set(key, out);
  }

  return out;
}

function normalizeMarkdownName(viewName) {
  let n = String(viewName ?? '').trim();
  if (!n) return '';

  n = n.replace(/\\/g, '/');

  if (isAbsolute(n)) {
    const rawExt = extname(n);
    const hasMdExt = rawExt && rawExt.toLowerCase() === MARKDOWN_EXT;
    return hasMdExt ? n : `${n}${MARKDOWN_EXT}`;
  }

  const rawExt = extname(n);
  const hasMdExt = rawExt && rawExt.toLowerCase() === MARKDOWN_EXT;

  let base = hasMdExt ? n.slice(0, -rawExt.length) : n;

  if (!base.includes('/')) {
    base = base.replace(/\./g, '/');
  }

  base = base.replace(/\/{2,}/g, '/');
  if (base.startsWith('/')) base = base.slice(1);

  return base + (hasMdExt ? rawExt : MARKDOWN_EXT);
}

function resolveMarkdownPath(viewName, rootDir) {
  const normalized = normalizeMarkdownName(viewName);
  if (!normalized) {
    const error = new Error('[rawnode-markdown] Empty markdown view name.');
    error.code = 'VIEW_MARKDOWN_NAME_REQUIRED';
    error.status = 422;
    throw error;
  }

  const root = __resolvedRoot(rootDir);
  const full = isAbsolute(normalized)
    ? resolve(normalized)
    : resolve(root, normalized);

  // Absolute paths remain compatible only when they resolve inside the
  // configured View root. Relative traversal and absolute root escape fail
  // through the same canonical RawNode View policy.
  if (full !== root && !full.startsWith(root + sep)) {
    const error = new Error(`[rawnode-markdown] Refusing to resolve markdown view outside root. view="${viewName}" resolved="${full}" root="${root}"`);
    error.code = 'VIEW_MARKDOWN_PATH_OUTSIDE_ROOT';
    error.status = 403;
    throw error;
  }

  return full;
}

async function loadMarkdownSource(viewName, rootDir, options = {}) {
  const filePath = resolveMarkdownPath(viewName, rootDir);
  options.executionBudget?.checkpoint?.('markdown:read');

  const cached = await MARKDOWN_SOURCE_CACHE.getOrFetch(filePath, async () => {
    const source = await readFile(filePath);
    const raw = source.toString('utf8');
    const parsed = parseFrontMatter(raw);
    return {
      filePath,
      bytes: source.byteLength,
      meta: parsed.meta,
      body: parsed.body,
    };
  });

  options.executionBudget?.consume?.('markdownBytes', Number(cached.bytes) || Buffer.byteLength(String(cached.body || '')), { filePath });
  return {
    filePath: cached.filePath,
    bytes: cached.bytes,
    meta: { ...(cached.meta || {}) },
    body: cached.body,
  };
}

function parseFrontMatter(source) {
  const input = String(source ?? '').replace(/\r\n?/g, '\n');

  if (!input.startsWith('---\n')) {
    return { meta: {}, body: input };
  }

  const lines = input.split('\n');
  let end = -1;

  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }

  if (end === -1) {
    return { meta: {}, body: input };
  }

  const metaLines = lines.slice(1, end);
  const body = lines.slice(end + 1).join('\n');
  const meta = Object.create(null);

  for (const line of metaLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const idx = trimmed.indexOf(':');
    if (idx <= 0) continue;

    const key = trimmed.slice(0, idx).trim();
    const rawValue = trimmed.slice(idx + 1).trim();

    if (!key) continue;
    meta[key] = parseFrontMatterValue(rawValue);
  }

  return { meta, body };
}

function parseFrontMatterValue(raw) {
  const value = String(raw ?? '').trim();

  if (!value) return '';

  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }

  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;

  if (/^-?\d+(?:\.\d+)?$/.test(value)) {
    return Number(value);
  }

  if (value.startsWith('[') && value.endsWith(']')) {
    return value
      .slice(1, -1)
      .split(',')
      .map((part) => parseFrontMatterValue(part.trim()))
      .filter((part) => part !== '');
  }

  return value;
}

function interpolateMeta(meta, data, tokenOptions) {
  const out = Object.create(null);

  for (const key of Object.keys(meta || {})) {
    const value = meta[key];

    if (typeof value === 'string') {
      out[key] = interpolateTokens(value, data, tokenOptions);
      continue;
    }

    if (Array.isArray(value)) {
      out[key] = value.map((entry) => (
        typeof entry === 'string'
          ? interpolateTokens(entry, data, tokenOptions)
          : entry
      ));
      continue;
    }

    out[key] = value;
  }

  return out;
}

function getPathValue(data, path) {
  if (!path) return undefined;

  const parts = String(path)
    .split('.')
    .map((part) => part.trim())
    .filter(Boolean);

  let current = data;

  for (const part of parts) {
    if (current == null) return undefined;

    if (part === '__proto__' || part === 'prototype' || part === 'constructor') {
      return undefined;
    }

    current = current[part];
  }

  return current;
}

function toTokenString(value) {
  if (value == null) return '';
  if (typeof value === 'function' || typeof value === 'symbol') return '';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return '';
    }
  }
  return String(value);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function interpolateTokens(text, data, tokenOptions = null) {
  const open = tokenOptions && typeof tokenOptions === 'object' && __rn_hasOwn(tokenOptions, 'open')
    ? String(tokenOptions.open)
    : '[[';
  const close = tokenOptions && typeof tokenOptions === 'object' && __rn_hasOwn(tokenOptions, 'close')
    ? String(tokenOptions.close)
    : ']]';

  if (!open || !close) return String(text ?? '');

  const pattern = new RegExp(`${escapeRegExp(open)}\\s*([A-Za-z0-9_$.\\-]+)\\s*${escapeRegExp(close)}`, 'g');

  return String(text ?? '').replace(pattern, (_match, expr) => {
    const value = getPathValue(data, expr);
    return toTokenString(value);
  });
}

function sanitizeHref(href, security = defaultViewSecurityPolicy) {
  return (security || defaultViewSecurityPolicy).sanitizeUrl(href, '#');
}

function stripMarkdown(text) {
  return String(text ?? '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/[*_~>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyHeading(text, seen) {
  let slug = String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (!slug) slug = 'section';

  const count = seen.get(slug) || 0;
  seen.set(slug, count + 1);

  return count === 0 ? slug : `${slug}-${count + 1}`;
}

function renderInline(text, security = defaultViewSecurityPolicy) {
  let source = String(text ?? '');
  const slots = [];

  const stash = (html) => `\u0000${slots.push(html) - 1}\u0000`;

  source = source.replace(/`([^`]+)`/g, (_match, code) => stash(`<code>${escape(code)}</code>`));

  source = source.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_match, alt, src, title) => {
    const safeSrc = escape(sanitizeHref(src, security));
    const safeAlt = escape(alt);
    const safeTitle = title ? ` title="${escape(title)}"` : '';
    return stash(`<img src="${safeSrc}" alt="${safeAlt}"${safeTitle}>`);
  });

  source = source.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_match, label, href, title) => {
    const safeHref = escape(sanitizeHref(href, security));
    const safeTitle = title ? ` title="${escape(title)}"` : '';
    return stash(`<a href="${safeHref}"${safeTitle}>${escape(label)}</a>`);
  });

  source = escape(source);

  source = source.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  source = source.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  source = source.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  source = source.replace(/_([^_]+)_/g, '<em>$1</em>');
  source = source.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  source = source.replace(/\u0000(\d+)\u0000/g, (_match, index) => slots[Number(index)] ?? '');

  return source;
}

function isBlank(line) {
  return /^\s*$/.test(line);
}

function __rn_md_normalizeFenceAttrKey(key) {
  return String(key ?? '')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();
}

const __RN_MD_FENCE_DOCSCODE_KEYS = new Set([
  'lang', 'language',
  'file', 'filename', 'title',
  'theme', 'theme-name', 'themename',
  'font', 'font-stack', 'fontstack',
  'ln', 'line-numbers', 'linenumbers',
  'wrap', 'wrap-lines', 'word-wrap', 'wordwrap',
  'hl', 'highlight', 'highlight-lines',
  'start', 'start-line', 'startline',
  'picker', 'theme-picker', 'themepicker',
  'ssr', 'ssr-highlight', 'ssrhighlight',
]);

function __rn_md_tokenizeFenceInfo(info) {
  const source = String(info ?? '').trim();
  if (!source) return [];

  const tokens = [];
  let i = 0;

  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i])) i++;
    if (i >= source.length) break;

    let token = '';
    let quote = '';

    while (i < source.length) {
      const ch = source[i];

      if (quote) {
        if (ch === '\\' && i + 1 < source.length) {
          token += source[i + 1];
          i += 2;
          continue;
        }

        if (ch === quote) {
          quote = '';
          i++;
          continue;
        }

        token += ch;
        i++;
        continue;
      }

      if (ch === '"' || ch === "'") {
        quote = ch;
        i++;
        continue;
      }

      if (/\s/.test(ch)) break;

      token += ch;
      i++;
    }

    if (token) tokens.push(token);

    while (i < source.length && /\s/.test(source[i])) i++;
  }

  return tokens;
}

function parseFenceInfo(info) {
  const tokens = __rn_md_tokenizeFenceInfo(info);
  const attrs = Object.create(null);
  let lang = '';
  let index = 0;

  if (tokens.length) {
    const first = tokens[0];
    const eqIndex = first.indexOf('=');
    const firstKey = __rn_md_normalizeFenceAttrKey(eqIndex === -1 ? first : first.slice(0, eqIndex));
    const looksLikeAttr = eqIndex !== -1 || __RN_MD_FENCE_DOCSCODE_KEYS.has(firstKey);

    if (!looksLikeAttr) {
      lang = String(first).trim();
      index = 1;
    }
  }

  for (; index < tokens.length; index++) {
    const token = tokens[index];
    const eqIndex = token.indexOf('=');

    if (eqIndex === -1) {
      const key = __rn_md_normalizeFenceAttrKey(token);
      if (!key) continue;
      attrs[key] = true;
      continue;
    }

    const key = __rn_md_normalizeFenceAttrKey(token.slice(0, eqIndex));
    if (!key) continue;

    attrs[key] = token.slice(eqIndex + 1);
  }

  if (!lang) {
    const declaredLang = attrs.lang ?? attrs.language;
    if (declaredLang != null && declaredLang !== true && declaredLang !== false) {
      lang = String(declaredLang).trim();
    }
  }

  return { lang, attrs };
}

function parseFence(line) {
  const match = String(line ?? '').match(/^\s*(```+|~~~+)(.*)$/);
  if (!match) return null;

  const info = parseFenceInfo(match[2] || '');

  return {
    fence: match[1],
    lang: info.lang || '',
    attrs: info.attrs,
  };
}

function isHeading(line) {
  return /^\s{0,3}#{1,6}\s+/.test(line);
}

function isHr(line) {
  return /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line);
}

function parseListMarker(line) {
  let match = String(line ?? '').match(/^(\s*)([-+*])\s+(.*)$/);
  if (match) {
    return { ordered: false, indent: match[1].length, text: match[3] };
  }

  match = String(line ?? '').match(/^(\s*)(\d+)[.)]\s+(.*)$/);
  if (match) {
    return { ordered: true, indent: match[1].length, text: match[3] };
  }

  return null;
}

function parseTableDivider(line) {
  const trimmed = String(line ?? '').trim();
  if (!trimmed.includes('|')) return null;

  let body = trimmed;
  if (body.startsWith('|')) body = body.slice(1);
  if (body.endsWith('|')) body = body.slice(0, -1);

  const parts = body.split('|').map((part) => part.trim());
  if (!parts.length) return null;

  const aligns = [];

  for (const part of parts) {
    if (!/^:?-{3,}:?$/.test(part)) return null;

    const left = part.startsWith(':');
    const right = part.endsWith(':');

    if (left && right) aligns.push('center');
    else if (right) aligns.push('right');
    else aligns.push('left');
  }

  return aligns;
}

function parseTableRow(line) {
  let body = String(line ?? '').trim();
  if (body.startsWith('|')) body = body.slice(1);
  if (body.endsWith('|')) body = body.slice(0, -1);
  return body.split('|').map((part) => part.trim());
}


const __RN_MD_COMPONENT_NAME_RE = /^[A-Za-z][A-Za-z0-9_.:-]*$/;
const __RN_MD_COMPONENT_RESERVED_NAMES = new Set([
  'endcomponent',
  'slot',
  'endslot',
]);

function __rn_md_componentKey(name) {
  return String(name ?? '').trim().toLowerCase();
}

function __rn_md_parseComponentValue(value) {
  if (value === true || value === false || value == null) return value;

  const raw = String(value).trim();
  const lower = raw.toLowerCase();

  if (lower === 'true') return true;
  if (lower === 'false') return false;
  if (lower === 'null') return null;

  if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }

  if ((raw.startsWith('[') && raw.endsWith(']')) || (raw.startsWith('{') && raw.endsWith('}'))) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  return raw;
}

function __rn_md_parseComponentAttrs(info) {
  const tokens = __rn_md_tokenizeFenceInfo(info);
  const attrs = Object.create(null);

  for (const token of tokens) {
    const eqIndex = String(token).indexOf('=');

    if (eqIndex === -1) {
      const key = String(token).trim();
      if (!key || key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
      attrs[key] = true;
      continue;
    }

    const key = String(token.slice(0, eqIndex)).trim();
    if (!key || key === '__proto__' || key === 'prototype' || key === 'constructor') continue;

    attrs[key] = __rn_md_parseComponentValue(token.slice(eqIndex + 1));
  }

  return attrs;
}

function __rn_md_normalizeComponentName(name, options = {}) {
  const raw = String(name ?? '').trim();
  if (!raw) return '';

  const componentOptions = options && typeof options.components === 'object'
    ? options.components
    : Object.create(null);

  const aliases = componentOptions.aliases && typeof componentOptions.aliases === 'object'
    ? componentOptions.aliases
    : null;

  if (aliases && __rn_hasOwn(aliases, raw)) {
    return String(aliases[raw] ?? '').trim().replace(/\\/g, '/').replace(/\.rnv$/i, '');
  }

  let normalized = raw
    .replace(/^x[-:.]/i, '')
    .replace(/\\/g, '/')
    .replace(/\./g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.rnv$/i, '');

  if (!normalized) return '';

  if (normalized.startsWith('components/')) return normalized;

  if (normalized.includes('/')) {
    return `components/${normalized}`;
  }

  const prefix = String(componentOptions.prefix || 'components/docs')
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '');

  return `${prefix}/${normalized}`;
}

function __rn_md_parseComponentOpening(line, options = {}) {
  const raw = String(line ?? '');
  const match = raw.match(/^\s*::([A-Za-z][A-Za-z0-9_.:-]*)(?:\s+(.*?))?\s*$/);
  if (!match) return null;

  const directiveName = String(match[1] || '').trim();
  const directiveKey = __rn_md_componentKey(directiveName);
  if (!directiveName || directiveKey.startsWith('end') || __RN_MD_COMPONENT_RESERVED_NAMES.has(directiveKey)) return null;

  let rest = String(match[2] || '').trim();
  let selfClosing = false;

  if (rest.endsWith('/')) {
    selfClosing = true;
    rest = rest.slice(0, -1).trim();
  }

  let componentName = directiveName;
  let attrInfo = rest;

  if (directiveKey === 'component') {
    const tokens = __rn_md_tokenizeFenceInfo(rest);
    if (!tokens.length) return null;

    componentName = String(tokens.shift() || '').trim();
    attrInfo = tokens.join(' ');
  }

  if (!__RN_MD_COMPONENT_NAME_RE.test(componentName)) return null;

  return {
    directiveName,
    directiveKey,
    componentName,
    componentView: __rn_md_normalizeComponentName(componentName, options),
    props: __rn_md_parseComponentAttrs(attrInfo),
    selfClosing,
  };
}

function __rn_md_parseComponentEnd(line) {
  const match = String(line ?? '').match(/^\s*::end([A-Za-z][A-Za-z0-9_.:-]*)\s*$/);
  if (!match) return null;
  return __rn_md_componentKey(match[1]);
}

function __rn_md_parseSlotOpen(line) {
  const match = String(line ?? '').match(/^\s*::slot\s+([A-Za-z][A-Za-z0-9_.:-]*)(?:\s+(.*?))?\s*$/);
  if (!match) return null;

  return {
    name: String(match[1] || '').trim(),
    props: __rn_md_parseComponentAttrs(String(match[2] || '').trim()),
  };
}

function __rn_md_isSlotEnd(line) {
  return /^\s*::endslot\s*$/.test(String(line ?? ''));
}

const __RN_MD_CODE_COMPONENT_NAMES = new Set([
  'code',
  'docscode',
  'snippet',
]);

function __rn_md_parseCodeComponentOpening(line) {
  const raw = String(line ?? '');
  const match = raw.match(/^\s*::([A-Za-z][A-Za-z0-9_.:-]*)(?:\s+(.*?))?\s*$/);
  if (!match) return null;

  const directiveName = String(match[1] || '').trim();
  const directiveKey = __rn_md_componentKey(directiveName);

  if (!__RN_MD_CODE_COMPONENT_NAMES.has(directiveKey)) return null;

  let rest = String(match[2] || '').trim();
  let selfClosing = false;

  if (rest.endsWith('/')) {
    selfClosing = true;
    rest = rest.slice(0, -1).trim();
  }

  const info = parseFenceInfo(rest);

  return {
    directiveName,
    directiveKey,
    selfClosing,
    fence: {
      fence: `::${directiveKey}`,
      lang: info.lang || '',
      attrs: info.attrs || Object.create(null),
    },
  };
}

function __rn_md_parseCodeComponentEnd(line) {
  const match = String(line ?? '').match(/^\s*::end([A-Za-z][A-Za-z0-9_.:-]*)\s*$/);
  if (!match) return null;

  const directiveKey = __rn_md_componentKey(match[1]);
  return __RN_MD_CODE_COMPONENT_NAMES.has(directiveKey) ? directiveKey : null;
}

function __rn_md_findCodeComponentEnd(lines, startIndex, opening = null) {
  const component = opening || __rn_md_parseCodeComponentOpening(lines[startIndex]);
  if (!component || component.selfClosing) return startIndex;

  for (let i = startIndex + 1; i < lines.length; i++) {
    const end = __rn_md_parseCodeComponentEnd(lines[i]);
    if (end && end === component.directiveKey) return i;
  }

  return -1;
}

function __rn_md_skipCodeComponent(lines, index, opening = null) {
  const component = opening || __rn_md_parseCodeComponentOpening(lines[index]);
  if (!component) return index;

  const end = __rn_md_findCodeComponentEnd(lines, index, component);
  return end >= index ? end : index;
}

function __rn_md_renderCodeComponentBlock(lines, startIndex, opening = null) {
  const component = opening || __rn_md_parseCodeComponentOpening(lines[startIndex]);
  if (!component) return null;

  if (component.selfClosing) {
    return {
      html: renderCodeBlock('', component.fence),
      nextIndex: startIndex + 1,
    };
  }

  const endIndex = __rn_md_findCodeComponentEnd(lines, startIndex, component);
  if (endIndex === -1) {
    return {
      html: renderCodeBlock('', component.fence),
      nextIndex: startIndex + 1,
    };
  }

  return {
    html: renderCodeBlock(lines.slice(startIndex + 1, endIndex).join('\n'), component.fence),
    nextIndex: endIndex + 1,
  };
}

function __rn_md_skipFence(lines, index) {
  const fence = parseFence(lines[index]);
  if (!fence) return index;

  let i = index + 1;
  while (i < lines.length && !String(lines[i]).match(new RegExp(`^\\s*${fence.fence}\\s*$`))) {
    i++;
  }

  return i < lines.length ? i : index;
}

function __rn_md_findComponentEnd(lines, startIndex, opening, options = {}) {
  const expected = opening.directiveKey || __rn_md_componentKey(opening.directiveName);
  let depth = 0;

  for (let i = startIndex + 1; i < lines.length; i++) {
    const fence = parseFence(lines[i]);
    if (fence) {
      i = __rn_md_skipFence(lines, i);
      continue;
    }

    const codeComponent = __rn_md_parseCodeComponentOpening(lines[i]);
    if (codeComponent) {
      i = __rn_md_skipCodeComponent(lines, i, codeComponent);
      continue;
    }

    const nested = __rn_md_parseComponentOpening(lines[i], options);
    if (nested && !nested.selfClosing && nested.directiveKey === expected) {
      depth++;
      continue;
    }

    const end = __rn_md_parseComponentEnd(lines[i]);
    if (!end || end !== expected) continue;

    if (depth > 0) {
      depth--;
      continue;
    }

    return i;
  }

  return -1;
}

async function __rn_md_renderComponentSlots(markdown, state, options = {}) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const defaultLines = [];
  const slots = Object.create(null);

  for (let i = 0; i < lines.length; i++) {
    const fence = parseFence(lines[i]);
    if (fence) {
      const end = __rn_md_skipFence(lines, i);
      defaultLines.push(...lines.slice(i, end + 1));
      i = end;
      continue;
    }

    const nestedComponent = __rn_md_parseComponentOpening(lines[i], options);
    if (nestedComponent && !nestedComponent.selfClosing) {
      const end = __rn_md_findComponentEnd(lines, i, nestedComponent, options);
      if (end !== -1) {
        defaultLines.push(...lines.slice(i, end + 1));
        i = end;
        continue;
      }
    }

    const slot = __rn_md_parseSlotOpen(lines[i]);

    if (!slot) {
      defaultLines.push(lines[i]);
      continue;
    }

    const slotLines = [];
    i++;

    while (i < lines.length && !__rn_md_isSlotEnd(lines[i])) {
      slotLines.push(lines[i]);
      i++;
    }

    const slotHtml = await renderMarkdownBody(slotLines.join('\n'), state, {
      ...options,
      trackToc: false,
    });

    slots[slot.name] = slotHtml;

    if (Object.keys(slot.props).length > 0) {
      slots[`${slot.name}Props`] = slot.props;
    }
  }

  const defaultHtml = await renderMarkdownBody(defaultLines.join('\n'), state, {
    ...options,
    trackToc: false,
  });

  return { defaultHtml, slots };
}

async function __rn_md_renderComponentFallback(opening, bodyMarkdown, state, options = {}) {
  const inner = await renderMarkdownBody(bodyMarkdown, state, {
    ...options,
    trackToc: false,
  });

  const safeName = escape(opening.componentName || opening.directiveName || 'component');
  return `<div class="rn-md-component rn-md-component-${safeName}" data-rn-md-component="${safeName}">${inner}</div>`;
}

async function __rn_md_renderComponentBlock(lines, startIndex, state, options = {}, opening = null) {
  const component = opening || __rn_md_parseComponentOpening(lines[startIndex], options);
  if (!component) return null;

  let endIndex = -1;
  let bodyMarkdown = '';

  if (!component.selfClosing) {
    endIndex = __rn_md_findComponentEnd(lines, startIndex, component, options);
  }

  if (endIndex !== -1) {
    bodyMarkdown = lines.slice(startIndex + 1, endIndex).join('\n');
  } else {
    component.selfClosing = true;
  }

  const slots = component.selfClosing
    ? { defaultHtml: '', slots: Object.create(null) }
    : await __rn_md_renderComponentSlots(bodyMarkdown, state, options);

  const renderer = typeof options.renderComponent === 'function'
    ? options.renderComponent
    : null;

  let html;

  if (renderer) {
    html = await renderer({
      name: component.componentView,
      component: component.componentView,
      rawName: component.componentName,
      directive: component.directiveName,
      props: component.props,
      slot: slots.defaultHtml,
      slots: slots.slots,
      markdown: bodyMarkdown,
      state,
      options,
    });
  } else {
    html = await __rn_md_renderComponentFallback(component, bodyMarkdown, state, options);
  }

  return {
    html: String(html ?? ''),
    nextIndex: endIndex === -1 ? startIndex + 1 : endIndex + 1,
  };
}

function __rn_md_takeFenceAttr(attrs, keys) {
  for (const key of keys) {
    if (!__rn_hasOwn(attrs, key)) continue;
    const value = attrs[key];
    delete attrs[key];
    return value;
  }
  return undefined;
}

function __rn_md_boolFenceAttr(value, defaultValue = false) {
  if (value === undefined) return defaultValue;
  if (value === true) return true;
  if (value === false || value == null) return false;

  const normalized = String(value).trim().toLowerCase();
  if (!normalized) return true;
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off' || normalized === 'disabled') {
    return false;
  }

  return true;
}

function __rn_md_stringFenceAttr(value) {
  if (value === undefined || value === null || value === true || value === false) return '';
  return String(value).trim();
}

function renderCodeBlock(code, fence) {
  const attrs = {
    ...(fence && fence.attrs && typeof fence.attrs === 'object' ? fence.attrs : Object.create(null)),
  };

  const declaredLang = fence && typeof fence.lang === 'string' ? fence.lang : '';
  const rawLang = declaredLang || __rn_md_stringFenceAttr(__rn_md_takeFenceAttr(attrs, ['lang', 'language']));
  const safeLang = String(rawLang || 'text').replace(/[^A-Za-z0-9_.-]/g, '') || 'text';

  const file = __rn_md_stringFenceAttr(__rn_md_takeFenceAttr(attrs, ['file', 'filename', 'title']));
  const theme = __rn_md_stringFenceAttr(__rn_md_takeFenceAttr(attrs, ['theme', 'theme-name', 'themename']));
  const font = __rn_md_stringFenceAttr(__rn_md_takeFenceAttr(attrs, ['font', 'font-stack', 'fontstack']));
  const hl = __rn_md_stringFenceAttr(__rn_md_takeFenceAttr(attrs, ['hl', 'highlight', 'highlight-lines']));
  const start = __rn_md_stringFenceAttr(__rn_md_takeFenceAttr(attrs, ['start', 'start-line', 'startline']));

  const ln = __rn_md_boolFenceAttr(__rn_md_takeFenceAttr(attrs, ['ln', 'line-numbers', 'linenumbers']));
  const wrap = __rn_md_boolFenceAttr(__rn_md_takeFenceAttr(attrs, ['wrap', 'wrap-lines', 'word-wrap', 'wordwrap']));
  const picker = __rn_md_boolFenceAttr(__rn_md_takeFenceAttr(attrs, ['picker', 'theme-picker', 'themepicker']));
  const ssr = __rn_md_boolFenceAttr(__rn_md_takeFenceAttr(attrs, ['ssr', 'ssr-highlight', 'ssrhighlight']), true);

  let docsCodeAttrs = ` lang="${escape(safeLang)}"`;
  if (file) docsCodeAttrs += ` file="${escape(file)}"`;
  if (theme) docsCodeAttrs += ` theme="${escape(theme)}"`;
  if (font) docsCodeAttrs += ` font="${escape(font)}"`;
  if (hl) docsCodeAttrs += ` hl="${escape(hl)}"`;
  if (start) docsCodeAttrs += ` start="${escape(start)}"`;
  if (picker) docsCodeAttrs += ` picker`;
  if (wrap) docsCodeAttrs += ` wrap`;
  if (ln) docsCodeAttrs += ` ln`;
  if (ssr) docsCodeAttrs += ` ssr`;

  for (const key of Object.keys(attrs)) {
    if (!/^[a-zA-Z0-9:_-]+$/.test(key)) continue;

    const value = attrs[key];
    if (value === undefined || value === null || value === false) continue;

    if (value === true) {
      docsCodeAttrs += ` ${key}`;
      continue;
    }

    docsCodeAttrs += ` ${key}="${escape(value)}"`;
  }

  const safeCode = String(code ?? '').replace(/<\/script/gi, '<\\/script');

  return (
    `<docs-code${docsCodeAttrs}>` +
      `<pre><code class="language-${escape(safeLang)}">${escape(code)}</code></pre>` +
      `<script type="text/plain">${safeCode}</script>` +
    `</docs-code>`
  );
}

function renderTable(lines, startIndex, options = {}) {
  const headerCells = parseTableRow(lines[startIndex]);
  const aligns = parseTableDivider(lines[startIndex + 1]);

  if (!aligns) return null;

  let i = startIndex + 2;
  const rows = [];

  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line) || !String(line).includes('|')) break;
    rows.push(parseTableRow(line));
    i++;
  }

  let html = '<table><thead><tr>';

  for (let c = 0; c < headerCells.length; c++) {
    const align = aligns[c] ? ` style="text-align:${aligns[c]}"` : '';
    html += `<th${align}>${renderInline(headerCells[c], options.security)}</th>`;
  }

  html += '</tr></thead>';

  if (rows.length) {
    html += '<tbody>';
    for (const row of rows) {
      html += '<tr>';
      for (let c = 0; c < headerCells.length; c++) {
        const align = aligns[c] ? ` style="text-align:${aligns[c]}"` : '';
        html += `<td${align}>${renderInline(row[c] ?? '', options.security)}</td>`;
      }
      html += '</tr>';
    }
    html += '</tbody>';
  }

  html += '</table>';

  return { html, nextIndex: i };
}

async function renderList(lines, startIndex, state, options) {
  const first = parseListMarker(lines[startIndex]);
  if (!first) return null;

  const tag = first.ordered ? 'ol' : 'ul';
  const baseIndent = first.indent;
  let i = startIndex;
  let html = `<${tag}>`;

  while (i < lines.length) {
    const marker = parseListMarker(lines[i]);
    if (!marker || marker.ordered !== first.ordered || marker.indent !== baseIndent) break;

    const itemLines = [marker.text];
    i++;

    while (i < lines.length) {
      if (isBlank(lines[i])) {
        const next = lines[i + 1];
        if (next != null && /^\s+/.test(next) && !isBlank(next)) {
          itemLines.push('');
          i++;
          continue;
        }
        break;
      }

      const nestedMarker = parseListMarker(lines[i]);
      if (nestedMarker && nestedMarker.indent === baseIndent) break;
      if (nestedMarker && nestedMarker.indent < baseIndent) break;

      if (/^\s+/.test(lines[i])) {
        itemLines.push(lines[i].slice(Math.min(lines[i].length, baseIndent + 2)));
        i++;
        continue;
      }

      itemLines.push(lines[i]);
      i++;
    }

    const inner = (await renderMarkdownBody(itemLines.join('\n'), state, { ...options, trackToc: false })).trim();
    html += `<li>${inner || renderInline(marker.text, options.security)}</li>`;

    while (i < lines.length && isBlank(lines[i])) i++;
  }

  html += `</${tag}>`;

  return { html, nextIndex: i };
}

async function renderBlockquote(lines, startIndex, state, options) {
  let i = startIndex;
  const parts = [];

  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      parts.push('');
      i++;
      continue;
    }

    const match = String(line).match(/^\s*>\s?(.*)$/);
    if (!match) break;
    parts.push(match[1]);
    i++;
  }

  const inner = await renderMarkdownBody(parts.join('\n'), state, { ...options, trackToc: false });
  return { html: `<blockquote>${inner}</blockquote>`, nextIndex: i };
}

function renderParagraph(lines, startIndex, options = {}) {
  let i = startIndex;
  const parts = [];

  while (i < lines.length) {
    const line = lines[i];
    const next = lines[i + 1];

    if (isBlank(line)) break;
    if (parseFence(line) || __rn_md_parseComponentOpening(line) || isHeading(line) || isHr(line) || /^\s*>/.test(line)) break;
    if (parseListMarker(line)) break;
    if (String(line).includes('|') && parseTableDivider(next)) break;

    parts.push(String(line).trim());
    i++;
  }

  return {
    html: `<p>${renderInline(parts.join(' '), options.security)}</p>`,
    nextIndex: i,
  };
}

async function renderMarkdownBody(markdown, state, options = {}) {
  const source = String(markdown ?? '').replace(/\r\n?/g, '\n');
  const lines = source.split('\n');
  let i = 0;
  let html = '';

  while (i < lines.length) {
    options.executionBudget?.checkpoint?.('markdown:parse');
    options.executionBudget?.consume?.('iterations', 1, { construct: 'markdown-line' });
    const line = lines[i];
    const next = lines[i + 1];

    if (isBlank(line)) {
      i++;
      continue;
    }

    const fence = parseFence(line);
    if (fence) {
      const buffer = [];
      i++;

      while (i < lines.length && !String(lines[i]).match(new RegExp(`^\\s*${fence.fence}\\s*$`))) {
        buffer.push(lines[i]);
        i++;
      }

      if (i < lines.length) i++;
      //html += renderCodeBlock(buffer.join('\n'), fence.lang);
      html += renderCodeBlock(buffer.join('\n'), fence);
      continue;
    }

    const codeComponent = __rn_md_parseCodeComponentOpening(line);
    if (codeComponent) {
      const rendered = __rn_md_renderCodeComponentBlock(lines, i, codeComponent);
      if (rendered) {
        html += rendered.html;
        i = rendered.nextIndex;
        continue;
      }
    }

    const component = __rn_md_parseComponentOpening(line, options);
    if (component) {
      const rendered = await __rn_md_renderComponentBlock(lines, i, state, options, component);
      if (rendered) {
        html += rendered.html;
        i = rendered.nextIndex;
        continue;
      }
    }

    const headingMatch = String(line).match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawText = headingMatch[2];
      const plainText = stripMarkdown(rawText);
      const id = slugifyHeading(plainText || `section-${level}`, state.slugCounts);

      if (options.trackToc !== false && level <= state.tocDepth) {
        state.toc.push({ id, level, text: plainText || `Section ${state.toc.length + 1}` });
      }

      html += `<h${level} id="${escape(id)}">${renderInline(rawText, options.security)}</h${level}>`;
      i++;
      continue;
    }

    if (isHr(line)) {
      html += '<hr>';
      i++;
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quoted = await renderBlockquote(lines, i, state, options);
      html += quoted.html;
      i = quoted.nextIndex;
      continue;
    }

    const table = String(line).includes('|') && parseTableDivider(next) ? renderTable(lines, i, options) : null;
    if (table) {
      html += table.html;
      i = table.nextIndex;
      continue;
    }

    const list = parseListMarker(line) ? await renderList(lines, i, state, options) : null;
    if (list) {
      html += list.html;
      i = list.nextIndex;
      continue;
    }

    const paragraph = renderParagraph(lines, i, options);
    html += paragraph.html;
    i = paragraph.nextIndex;
  }

  return html;
}

export async function compileMarkdownView(viewName, rootDir, data = {}, options = {}) {
  const source = await loadMarkdownSource(viewName, rootDir, options);

  const tokenData = {
    ...(data && typeof data === 'object' ? data : {}),
    ...(source.meta || {}),
  };

  const tokenOptions = (options && typeof options.tokens === 'object') ? options.tokens : null;
  const shouldInterpolate = options?.tokens !== false;

  const meta = shouldInterpolate
    ? interpolateMeta(source.meta || {}, tokenData, tokenOptions)
    : { ...(source.meta || {}) };

  let markdown = shouldInterpolate
    ? interpolateTokens(source.body, tokenData, tokenOptions)
    : source.body;

  const pipeline = options?.pipeline && typeof options.pipeline.run === 'function' ? options.pipeline : null;
  const pipelineContext = { viewName, rootDir, data, options, source, meta };

  if (pipeline) {
    markdown = await pipeline.run('beforeParse', markdown, pipelineContext);
  }

  const security = options?.security || defaultViewSecurityPolicy;
  options?.executionBudget?.checkpoint?.('markdown:interpolate');
  const state = {
    toc: [],
    tocDepth: Number.isFinite(Number(options?.tocDepth ?? meta.tocDepth))
      ? Math.max(1, Math.min(6, Number(options?.tocDepth ?? meta.tocDepth)))
      : 3,
    slugCounts: new Map(),
  };

  let html = await renderMarkdownBody(markdown, state, {
    trackToc: options?.toc !== false && meta.toc !== false,
    renderComponent: typeof options?.renderComponent === 'function' ? options.renderComponent : null,
    components: options?.components,
    security,
    executionBudget: options?.executionBudget || null,
    signal: options?.signal || null,
  });

  if (pipeline) {
    html = await pipeline.run('afterHtml', html, { ...pipelineContext, markdown, toc: state.toc });
  }

  const title =
    (typeof options?.title === 'string' && options.title) ||
    (typeof meta.title === 'string' && meta.title) ||
    (state.toc[0] ? state.toc[0].text : null) ||
    null;

  const result = {
    filePath: source.filePath,
    meta,
    markdown,
    html,
    toc: state.toc,
    title,
  };

  return pipeline ? await pipeline.run('afterCompile', result, { ...pipelineContext, markdown, html, toc: state.toc, title }) : result;
}
