'use strict';

import { readFile } from 'node:fs/promises';
import { UniversalViewConfigurationError } from '../errors/UniversalViewError.js';
import { byteLength, deepFreeze, sha256, uniqueStrings } from '../support/safe.js';
import { UNIVERSAL_DEFAULT_LIMITS } from '../constants.js';

const STRING_LITERAL = /(['"])((?:\\.|(?!\1)[\s\S])*)\1/;

function decodeString(value) {
  try { return JSON.parse(`"${String(value).replace(/"/g, '\\"')}"`); }
  catch { return String(value); }
}

function firstString(args) {
  const match = String(args || '').match(STRING_LITERAL);
  return match ? decodeString(match[2]) : null;
}

function stringLiterals(args, max = 256) {
  const output = [];
  const regex = /(['"])((?:\\.|(?!\1)[\s\S])*?)\1/g;
  let match;
  while ((match = regex.exec(String(args || ''))) && output.length < max) output.push(decodeString(match[2]));
  return uniqueStrings(output, { max, maxBytes: 2_048 });
}

function strategyFrom(args, fallback = 'load') {
  const value = String(args || '');
  const keyed = value.match(/(?:hydrate|strategy|mode)\s*:\s*(['"])([^'"]+)\1/i);
  if (keyed) return keyed[2];
  const strings = stringLiterals(value, 4);
  return strings[1] || fallback;
}

function keyedString(args, names = []) {
  const alternation = names.map((name) => String(name).replace(/[^a-z0-9_$-]/gi, '')).filter(Boolean).join('|');
  if (!alternation) return null;
  const keyed = String(args || '').match(new RegExp(`(?:${alternation})\\s*:\\s*(['\"])([^'\"]+)\\1`, 'i'));
  return keyed ? keyed[2] : null;
}

function moduleFrom(args) {
  const keyed = keyedString(args, ['module', 'specifier', 'client', 'src', 'import', 'url']);
  if (keyed) return keyed;
  const candidate = firstString(args);
  return candidate && /^(?:#|\.?\.?\/|\/|https?:)/i.test(candidate) ? candidate : null;
}

function islandNameFrom(args, index = 0) {
  const keyed = keyedString(args, ['name', 'id', 'key']);
  if (keyed) return keyed;
  const candidate = firstString(args);
  if (candidate && !/^(?:#|\.?\.?\/|\/|https?:)/i.test(candidate)) return candidate;
  const module = moduleFrom(args);
  if (!module) return null;
  const clean = String(module).split(/[?#]/, 1)[0].replace(/\\/g, '/').replace(/\.(?:m?js|cjs)$/i, '');
  const basename = clean.slice(clean.lastIndexOf('/') + 1).replace(/[^a-z0-9._:-]+/gi, '-').replace(/^-+|-+$/g, '');
  return basename || `island-${index + 1}`;
}

function islandSelectorFrom(args, name) {
  const selector = keyedString(args, ['selector']);
  if (selector) return selector;
  const wrapperId = keyedString(args, ['wrapperId']);
  if (wrapperId) return `#${wrapperId}`;
  const id = keyedString(args, ['id']) || name;
  if (id) return `#rnr-${String(id).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  return null;
}

function scanDirectives(source, name, max = 10_000) {
  const output = [];
  const marker = `@${name}`;
  let cursor = 0;
  while (cursor < source.length && output.length < max) {
    const start = source.indexOf(marker, cursor);
    if (start === -1) break;
    let index = start + marker.length;
    while (/\s/.test(source[index] || '')) index++;
    if (source[index] !== '(') { cursor = index; continue; }
    const bodyStart = ++index;
    let depth = 1;
    let quote = null;
    let escaped = false;
    for (; index < source.length; index++) {
      const character = source[index];
      if (quote) {
        if (escaped) escaped = false;
        else if (character === '\\') escaped = true;
        else if (character === quote) quote = null;
        continue;
      }
      if (character === '"' || character === "'" || character === '`') { quote = character; continue; }
      if (character === '(') depth++;
      else if (character === ')' && --depth === 0) break;
    }
    if (depth !== 0) break;
    output.push({ start, end: index + 1, args: source.slice(bodyStart, index) });
    cursor = index + 1;
  }
  return output;
}

export class UniversalSourceAnalyzer {
  constructor(options = {}) {
    this.view = options.view || null;
    this.maxSourceBytes = Number(options.maxSourceBytes) || UNIVERSAL_DEFAULT_LIMITS.maxDescriptorBytes * 16;
  }

  async analyze(viewName, options = {}) {
    if (!this.view?.resolver?.resolve) throw new UniversalViewConfigurationError('UniversalSourceAnalyzer requires an active RawView resolver.', { code: 'UNIVERSAL_VIEW_RESOLVER_REQUIRED' });
    const file = await this.view.resolver.resolve(viewName, options);
    const source = await readFile(file, 'utf8');
    const bytes = byteLength(source);
    const maxSourceBytes = Number(options.maxSourceBytes) || this.maxSourceBytes;
    if (bytes > maxSourceBytes) throw new UniversalViewConfigurationError(`Universal View source exceeds ${maxSourceBytes} bytes.`, { code: 'UNIVERSAL_VIEW_SOURCE_BYTES', details: { file, bytes, maxSourceBytes } });

    const capabilities = new Set();
    const islands = [];
    const companions = [];
    const resources = [];
    const stateKeys = [];
    const warnings = [];

    for (const item of scanDirectives(source, 'capabilities')) for (const capability of stringLiterals(item.args, 64)) capabilities.add(capability);
    for (const item of scanDirectives(source, 'publicState')) stateKeys.push(...stringLiterals(item.args, 4_096));

    for (const [index, item] of scanDirectives(source, 'island').entries()) {
      const name = islandNameFrom(item.args, index);
      if (!name) { warnings.push({ code: 'UNIVERSAL_VIEW_DYNAMIC_ISLAND', offset: item.start }); continue; }
      const id = keyedString(item.args, ['id', 'key']) || name;
      islands.push({
        id,
        name,
        selector: islandSelectorFrom(item.args, name),
        strategy: strategyFrom(item.args),
        module: moduleFrom(item.args),
      });
      capabilities.add('islands');
    }

    for (const [index, item] of [...scanDirectives(source, 'client'), ...scanDirectives(source, 'companion')].entries()) {
      const module = moduleFrom(item.args) || firstString(item.args);
      if (!module) { warnings.push({ code: 'UNIVERSAL_VIEW_DYNAMIC_COMPANION', offset: item.start }); continue; }
      companions.push({
        id: keyedString(item.args, ['id', 'name', 'key']) || `companion:${index}`,
        module,
        strategy: strategyFrom(item.args),
      });
      capabilities.add('companions');
    }

    for (const item of scanDirectives(source, 'resource')) {
      const key = firstString(item.args);
      if (!key) { warnings.push({ code: 'UNIVERSAL_VIEW_DYNAMIC_RESOURCE', offset: item.start }); continue; }
      resources.push({ key });
      capabilities.add('resources');
      capabilities.add('cache');
    }

    if (/\br-(?:if|show|model|for|on|bind|link|prefetch|animate)(?::|\.|\s|=)/.test(source) || /\s@[a-z][\w.-]*\s*=|\s:[a-z][\w.-]*\s*=/i.test(source)) capabilities.add('directives');
    if (/\{\{[\s\S]*?\}\}|\{!![\s\S]*?!!\}/.test(source)) capabilities.add('reactivity');
    if (/\b(?:resource|createResource|useResource)\s*\(/.test(source)) capabilities.add('resources');
    if (/\b(?:Store|Model|mvc)\b/.test(source)) capabilities.add('mvc');
    if (/\b(?:RawSocketClient|WebSocket|realtime)\b|@realtime\s*\(/.test(source)) capabilities.add('realtime');
    if (/\b(?:raw-live|rn-live|data-rn-live|data-rn-component-id)\b/.test(source)) capabilities.add('live');
    if (/\b(?:data-rn-sdspa|sdspa:)\b/.test(source)) capabilities.add('sdspa');
    if (/\b(?:raw-editor|data-rn-editor|data-editor-document)\b/.test(source)) capabilities.add('editor');

    const dynamicIslandAttributes = source.match(/data-rn(?:r)?-island\s*=\s*(['"])(.*?)\1/gi) || [];
    for (const attribute of dynamicIslandAttributes) {
      const match = attribute.match(/=\s*(['"])(.*?)\1/);
      const name = match?.[2];
      if (name && !islands.some((entry) => entry.name === name)) islands.push({ id: `${name}:${islands.length}`, name, strategy: 'load' });
      if (name) capabilities.add('islands');
    }

    return deepFreeze({
      view: String(viewName),
      file,
      sourceBytes: bytes,
      sourceHash: sha256(source),
      capabilities: [...capabilities].sort(),
      islands,
      companions,
      resources,
      publicStateKeys: uniqueStrings(stateKeys, { max: 4_096, maxBytes: 2_048 }),
      warnings,
      metadata: {
        hydrationMarkers: /\{\{[\s\S]*?\}\}|\{!![\s\S]*?!!\}/.test(source),
        directives: /\br-[a-z]/.test(source),
        dynamicModules: warnings.some((warning) => /DYNAMIC_(?:ISLAND|COMPANION)/.test(warning.code)),
      },
    });
  }
}

export default UniversalSourceAnalyzer;
