'use strict';

import { createEditorId, EditorIdGenerator } from './uid.js';
import { escapeHtml, escapeAttr, safeUrl, escapeScriptText } from './escape.js';
import { EditorSecurityPolicy } from '../security/EditorSecurityPolicy.js';
import { EditorValidationError } from './EditorError.js';
import { assertBytes, utf8Bytes } from './Limits.js';

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clampHeadingLevel(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 2;
  return Math.max(1, Math.min(6, Math.trunc(n)));
}

function clonePrimitiveObject(input) {
  if (!isPlainObject(input)) return Object.create(null);
  const out = Object.create(null);
  for (const [key, value] of Object.entries(input)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) out[key] = value;
  }
  return out;
}

function marksEqual(a, b) {
  const ka = Object.keys(a).filter((key) => key !== 'text').sort();
  const kb = Object.keys(b).filter((key) => key !== 'text').sort();
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i] || a[ka[i]] !== b[kb[i]]) return false;
  }
  return true;
}

export function mergeAdjacentEditorLeaves(children) {
  const out = [];
  for (const child of Array.isArray(children) ? children : []) {
    if (!child || typeof child.text !== 'string') continue;
    const previous = out[out.length - 1];
    if (previous && marksEqual(previous, child)) previous.text += child.text;
    else out.push({ ...child });
  }
  return out.length ? out : [{ text: '' }];
}

function textFromChildren(children) {
  if (!Array.isArray(children)) return '';
  let out = '';
  for (const child of children) {
    if (child && typeof child.text === 'string') out += child.text;
  }
  return out;
}

function normalizeCodeAttrs(attrs, defaults = {}) {
  const input = isPlainObject(attrs) ? attrs : {};
  return {
    lang: String(input.lang || input.language || defaults.lang || 'js').toLowerCase().trim().slice(0, 64),
    theme: String(input.theme || defaults.theme || 'vs-modern').toLowerCase().trim().slice(0, 128),
    lineNumbers: input.lineNumbers !== false,
    wrap: input.wrap === true,
    highlightedLines: typeof input.highlightedLines === 'string'
      ? input.highlightedLines.slice(0, 16_384)
      : '',
    startLine: Number.isFinite(Number(input.startLine))
      ? Math.max(1, Math.trunc(Number(input.startLine)))
      : 1,
  };
}

export class EditorSchema {
  constructor(options = {}) {
    this.version = Number.isFinite(Number(options.version)) ? Math.max(1, Math.trunc(Number(options.version))) : 1;
    this.security = options.security instanceof EditorSecurityPolicy
      ? options.security
      : new EditorSecurityPolicy(options.security || { limits: options.limits || {} });
    this.limits = options.limits || this.security.limits || {};
    this.idGenerator = options.idGenerator || new EditorIdGenerator();
    this.unknownBlockPolicy = options.unknownBlockPolicy || 'preserve';
    this.duplicateRegistration = options.duplicateRegistration || 'reject';
    this.blocks = new Map();
    this.marks = new Map();
    this.migrations = new Map();
    this.compiled = false;
  }

  _assertMutable() {
    if (this.compiled) {
      throw new EditorValidationError('Editor schema is already compiled and cannot be mutated.', {
        code: 'EDITOR_SCHEMA_COMPILED',
      });
    }
  }

  block(type, definition = {}) {
    this._assertMutable();
    const key = String(type || '').trim();
    if (!key) throw new EditorValidationError('[editor.schema] block type is required', { code: 'EDITOR_BLOCK_TYPE_REQUIRED' });
    if (this.blocks.has(key) && this.duplicateRegistration !== 'replace') {
      throw new EditorValidationError(`[editor.schema] block type "${key}" is already registered`, {
        code: 'EDITOR_BLOCK_DUPLICATE',
        details: { type: key },
      });
    }

    this.blocks.set(key, Object.freeze({
      type: key,
      version: Number.isFinite(Number(definition.version)) ? Math.max(1, Math.trunc(Number(definition.version))) : 1,
      normalize: typeof definition.normalize === 'function' ? definition.normalize : null,
      validate: typeof definition.validate === 'function' ? definition.validate : null,
      renderHtml: typeof definition.renderHtml === 'function' ? definition.renderHtml : null,
      plainText: typeof definition.plainText === 'function' ? definition.plainText : null,
      capabilities: Object.freeze({ ...(definition.capabilities || {}) }),
      metadata: Object.freeze({ ...(definition.metadata || {}) }),
    }));
    return this;
  }

  mark(type, definition = {}) {
    this._assertMutable();
    const key = String(type || '').trim();
    if (!key) throw new EditorValidationError('[editor.schema] mark type is required', { code: 'EDITOR_MARK_TYPE_REQUIRED' });
    if (this.marks.has(key) && this.duplicateRegistration !== 'replace') {
      throw new EditorValidationError(`[editor.schema] mark type "${key}" is already registered`, {
        code: 'EDITOR_MARK_DUPLICATE',
        details: { type: key },
      });
    }

    this.marks.set(key, Object.freeze({
      type: key,
      priority: Number.isFinite(Number(definition.priority)) ? Number(definition.priority) : 10,
      normalize: typeof definition.normalize === 'function' ? definition.normalize : ((value) => value === true ? true : undefined),
      render: typeof definition.render === 'function' ? definition.render : null,
      excludes: new Set(Array.isArray(definition.excludes) ? definition.excludes.map(String) : []),
      inclusive: definition.inclusive !== false,
    }));
    return this;
  }

  migration(fromVersion, toVersion, migrate) {
    this._assertMutable();
    const from = Math.max(1, Math.trunc(Number(fromVersion)));
    const to = Math.max(1, Math.trunc(Number(toVersion)));
    if (to <= from || typeof migrate !== 'function') {
      throw new EditorValidationError('Editor schema migration requires an increasing version and a function.', {
        code: 'EDITOR_SCHEMA_MIGRATION_INVALID',
      });
    }
    this.migrations.set(from, Object.freeze({ from, to, migrate }));
    return this;
  }

  compile() {
    if (!this.blocks.has('paragraph')) {
      throw new EditorValidationError('Editor schema requires a paragraph block.', {
        code: 'EDITOR_SCHEMA_PARAGRAPH_REQUIRED',
      });
    }
    this.compiled = true;
    return this;
  }

  hasBlock(type) {
    return this.blocks.has(String(type || ''));
  }

  getBlock(type, options = {}) {
    const exact = this.blocks.get(String(type || '')) || null;
    if (exact || options.fallback === false) return exact;
    return this.blocks.get('paragraph') || null;
  }

  hasMark(type) {
    return this.marks.has(String(type || ''));
  }

  normalizeChildren(children) {
    if (!Array.isArray(children)) return [{ text: '' }];
    const out = [];

    for (const child of children) {
      if (!child || typeof child !== 'object') continue;
      const leaf = { text: String(child.text ?? '') };

      for (const [name, definition] of this.marks.entries()) {
        let rawValue;
        if (name === 'link') rawValue = child.link ?? child.href;
        else rawValue = child[name];
        const normalized = definition.normalize(rawValue, child, this);
        if (normalized !== undefined && normalized !== false && normalized !== null && normalized !== '') {
          if (name === 'link') leaf.href = String(normalized);
          else leaf[name] = normalized;
        }
      }

      out.push(leaf);
    }

    const merged = mergeAdjacentEditorLeaves(out);
    const textBytes = utf8Bytes(textFromChildren(merged));
    if (this.limits.maxTextBytes && textBytes > this.limits.maxTextBytes) {
      throw new EditorValidationError('Editor text block exceeds the configured text limit.', {
        code: 'EDITOR_TEXT_TOO_LARGE',
        details: { bytes: textBytes, maxBytes: this.limits.maxTextBytes },
      });
    }
    return merged;
  }

  renderInline(children, context = {}) {
    const list = this.normalizeChildren(children);
    let out = '';

    for (const child of list) {
      let html = escapeHtml(child.text);
      const active = [];
      for (const [name, definition] of this.marks.entries()) {
        const value = name === 'link' ? child.href : child[name];
        if (value !== undefined && value !== false && value !== null && value !== '') {
          active.push({ name, value, definition });
        }
      }
      active.sort((a, b) => a.definition.priority - b.definition.priority || a.name.localeCompare(b.name));
      for (const item of active) {
        if (item.definition.render) html = item.definition.render(html, item.value, child, context, this);
      }
      out += html;
    }

    return out;
  }

  normalizeTextBlock(block, fallbackType = 'paragraph') {
    return {
      id: String(block?.id || this.idGenerator.create('blk')),
      type: String(block?.type || fallbackType),
      children: this.normalizeChildren(block?.children),
    };
  }

  normalizeUnknownBlock(raw) {
    if (this.unknownBlockPolicy === 'reject') {
      throw new EditorValidationError(`[editor.schema] unknown block type: ${raw?.type || 'unknown'}`, {
        code: 'EDITOR_BLOCK_UNKNOWN',
        details: { type: raw?.type || null },
      });
    }

    if (this.unknownBlockPolicy === 'paragraph') {
      return this.normalizeTextBlock({ ...raw, type: 'paragraph' }, 'paragraph');
    }

    const sanitized = this.security.sanitizeObject(raw, {
      label: 'unknown editor block',
      maxBytes: this.limits.maxBlockBytes,
      maxDepth: this.limits.maxMetaDepth,
      maxKeys: this.limits.maxObjectKeys,
    }) || Object.create(null);

    return {
      ...sanitized,
      id: String(sanitized.id || this.idGenerator.create('blk')),
      type: String(sanitized.type || raw?.type || 'unknown'),
      __unknown: true,
    };
  }

  normalizeBlock(block) {
    const raw = isPlainObject(block) ? block : { type: 'paragraph', children: [{ text: '' }] };
    const type = String(raw.type || 'paragraph');
    const definition = this.getBlock(type, { fallback: false });
    if (!definition) return this.normalizeUnknownBlock(raw);

    const normalized = definition.normalize
      ? definition.normalize(raw, this)
      : { ...raw, id: String(raw.id || this.idGenerator.create('blk')) };

    if (!isPlainObject(normalized)) {
      throw new EditorValidationError(`[editor.schema] normalizer for "${type}" must return an object`, {
        code: 'EDITOR_BLOCK_NORMALIZER_INVALID',
        details: { type },
      });
    }

    normalized.id = String(normalized.id || this.idGenerator.create('blk'));
    normalized.type = String(normalized.type || definition.type);
    this.security.assertBlock(normalized);
    return normalized;
  }

  diagnoseBlock(block, path = '') {
    const diagnostics = [];
    if (!block || typeof block !== 'object') {
      diagnostics.push({ code: 'EDITOR_BLOCK_INVALID', path, message: 'Block must be an object.' });
      return diagnostics;
    }
    if (!block.id) diagnostics.push({ code: 'EDITOR_BLOCK_ID_REQUIRED', path: `${path}.id`, message: 'Block id is required.' });
    if (!block.type) diagnostics.push({ code: 'EDITOR_BLOCK_TYPE_REQUIRED', path: `${path}.type`, message: 'Block type is required.' });

    const definition = this.getBlock(block.type, { fallback: false });
    if (!definition) {
      if (this.unknownBlockPolicy === 'reject') diagnostics.push({ code: 'EDITOR_BLOCK_UNKNOWN', path: `${path}.type`, message: `Unknown block type "${block.type}".` });
      return diagnostics;
    }

    if (definition.validate) {
      const result = definition.validate(block, this);
      if (result === false) diagnostics.push({ code: 'EDITOR_BLOCK_SCHEMA_INVALID', path, message: `Invalid ${block.type} block.` });
      else if (Array.isArray(result)) diagnostics.push(...result);
      else if (typeof result === 'string') diagnostics.push({ code: 'EDITOR_BLOCK_SCHEMA_INVALID', path, message: result });
    }
    return diagnostics;
  }

  validateBlock(block, path = '') {
    const diagnostics = this.diagnoseBlock(block, path);
    if (diagnostics.length) {
      throw new EditorValidationError(`[editor.schema] invalid block: ${block?.type || 'unknown'}`, {
        code: diagnostics[0].code || 'EDITOR_BLOCK_INVALID',
        details: { diagnostics },
      });
    }
    this.security.assertBlock(block);
    return true;
  }

  validateDocument(document) {
    const diagnostics = [];
    const ids = new Set();
    const blocks = Array.isArray(document?.blocks) ? document.blocks : [];
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      const path = `blocks[${index}]`;
      diagnostics.push(...this.diagnoseBlock(block, path));
      const id = String(block?.id || '');
      if (id && ids.has(id)) diagnostics.push({ code: 'EDITOR_BLOCK_ID_DUPLICATE', path: `${path}.id`, message: `Duplicate block id "${id}".` });
      if (id) ids.add(id);
    }
    if (diagnostics.length) {
      throw new EditorValidationError('Editor document failed schema validation.', {
        details: { diagnostics },
      });
    }
    this.security.assertDocument(document);
    return true;
  }

  renderBlock(block, context = {}) {
    const normalized = this.normalizeBlock(block);
    const definition = this.getBlock(normalized.type, { fallback: false });

    if (!definition) {
      return `<div class="rn-editor-unknown-block" data-rn-block="${escapeAttr(normalized.id)}" data-rn-block-type="${escapeAttr(normalized.type)}" role="note">Unsupported block: ${escapeHtml(normalized.type)}</div>`;
    }

    const output = definition.renderHtml
      ? definition.renderHtml(normalized, context, this)
      : `<p data-rn-block="${escapeAttr(normalized.id)}">${this.renderInline(normalized.children, context)}</p>`;

    if (this.security.isTrustedHtml(output)) return String(output);
    if (typeof output !== 'string') {
      throw new EditorValidationError(`Renderer for block "${normalized.type}" must return a string.`, {
        code: 'EDITOR_RENDERER_OUTPUT_INVALID',
      });
    }
    assertBytes(output, context.maxBlockOutputBytes || this.limits.maxBlockBytes || 0, 'rendered editor block');
    return output;
  }

  plainText(block) {
    const normalized = this.normalizeBlock(block);
    const definition = this.getBlock(normalized.type, { fallback: false });
    if (definition?.plainText) return String(definition.plainText(normalized, this) ?? '');
    if (normalized.__unknown) return '';
    return textFromChildren(normalized.children);
  }

  migrateDocument(document, targetVersion = this.version, context = {}) {
    let current = isPlainObject(document) ? { ...document } : {};
    let version = Number.isFinite(Number(current.schemaVersion)) ? Math.max(1, Math.trunc(Number(current.schemaVersion))) : 1;
    const target = Math.max(version, Math.trunc(Number(targetVersion) || this.version));
    const applied = [];

    while (version < target) {
      const migration = this.migrations.get(version);
      if (!migration) {
        throw new EditorValidationError(`No editor schema migration registered from version ${version}.`, {
          code: 'EDITOR_SCHEMA_MIGRATION_MISSING',
          details: { version, target },
        });
      }
      current = migration.migrate(current, context, this);
      version = migration.to;
      current.schemaVersion = version;
      applied.push({ from: migration.from, to: migration.to });
    }

    return { document: current, applied };
  }

  snapshot() {
    return {
      version: this.version,
      compiled: this.compiled,
      blocks: Array.from(this.blocks.values()).map((item) => ({ type: item.type, version: item.version, capabilities: item.capabilities })),
      marks: Array.from(this.marks.values()).map((item) => ({ type: item.type, priority: item.priority, inclusive: item.inclusive })),
      migrations: Array.from(this.migrations.values()).map(({ from, to }) => ({ from, to })),
      unknownBlockPolicy: this.unknownBlockPolicy,
    };
  }
}

export function createDefaultEditorSchema(options = {}) {
  const schema = new EditorSchema(options);

  schema.mark('code', {
    priority: 10,
    normalize(value) { return value === true ? true : undefined; },
    render(html) { return `<code>${html}</code>`; },
  });
  schema.mark('bold', {
    priority: 20,
    normalize(value) { return value === true ? true : undefined; },
    render(html) { return `<strong>${html}</strong>`; },
  });
  schema.mark('italic', {
    priority: 30,
    normalize(value) { return value === true ? true : undefined; },
    render(html) { return `<em>${html}</em>`; },
  });
  schema.mark('link', {
    priority: 40,
    normalize(value) {
      if (typeof value !== 'string' || !value.trim()) return undefined;
      return safeUrl(value, { policy: schema.security, kind: 'link' });
    },
    render(html, href) {
      return `<a href="${escapeAttr(safeUrl(href, { policy: schema.security, kind: 'link' }))}" rel="noopener noreferrer">${html}</a>`;
    },
  });

  schema.block('paragraph', {
    normalize(block) {
      return schema.normalizeTextBlock({ ...block, type: 'paragraph' }, 'paragraph');
    },
    renderHtml(block, context) {
      return `<p data-rn-block="${escapeAttr(block.id)}">${schema.renderInline(block.children, context)}</p>`;
    },
  });

  schema.block('heading', {
    normalize(block) {
      return {
        ...schema.normalizeTextBlock({ ...block, type: 'heading' }, 'heading'),
        level: clampHeadingLevel(block?.level),
      };
    },
    renderHtml(block, context) {
      const level = clampHeadingLevel(block.level);
      return `<h${level} data-rn-block="${escapeAttr(block.id)}">${schema.renderInline(block.children, context)}</h${level}>`;
    },
  });

  schema.block('quote', {
    normalize(block) {
      return schema.normalizeTextBlock({ ...block, type: 'quote' }, 'quote');
    },
    renderHtml(block, context) {
      return `<blockquote data-rn-block="${escapeAttr(block.id)}">${schema.renderInline(block.children, context)}</blockquote>`;
    },
  });

  schema.block('code', {
    normalize(block) {
      const code = String(block?.code ?? '');
      if (schema.limits.maxCodeBytes && utf8Bytes(code) > schema.limits.maxCodeBytes) {
        throw new EditorValidationError('Code block exceeds the configured size limit.', {
          code: 'EDITOR_CODE_TOO_LARGE',
          details: { bytes: utf8Bytes(code), maxBytes: schema.limits.maxCodeBytes },
        });
      }
      return {
        id: String(block?.id || schema.idGenerator.create('blk')),
        type: 'code',
        code,
        attrs: normalizeCodeAttrs(block?.attrs, {
          theme: options.codeTheme,
        }),
      };
    },
    plainText(block) {
      return String(block.code || '');
    },
    renderHtml(block) {
      const attrs = normalizeCodeAttrs(block.attrs, { theme: options.codeTheme });
      const attr = [
        `lang="${escapeAttr(attrs.lang)}"`,
        `theme="${escapeAttr(attrs.theme)}"`,
        attrs.lineNumbers ? 'line-numbers' : '',
        attrs.wrap ? 'wrap' : '',
        attrs.highlightedLines ? `highlight-lines="${escapeAttr(attrs.highlightedLines)}"` : '',
        attrs.startLine > 1 ? `start-line="${escapeAttr(attrs.startLine)}"` : '',
        'ssr',
      ].filter(Boolean).join(' ');

      return [
        `<div class="rn-editor-code-block" data-rn-block="${escapeAttr(block.id)}">`,
        `<docs-code ${attr}>`,
        `<script type="text/plain">${escapeScriptText(block.code)}</script>`,
        `</docs-code>`,
        `</div>`,
      ].join('');
    },
  });

  schema.block('image', {
    normalize(block) {
      return {
        id: String(block?.id || schema.idGenerator.create('blk')),
        type: 'image',
        src: safeUrl(block?.src || '', { policy: schema.security, kind: 'image' }),
        alt: String(block?.alt || '').slice(0, 16_384),
        caption: schema.normalizeChildren(block?.caption || []),
        meta: clonePrimitiveObject(block?.meta),
      };
    },
    plainText(block) {
      return [block.alt, textFromChildren(block.caption)].filter(Boolean).join(' ');
    },
    renderHtml(block, context) {
      const caption = textFromChildren(block.caption);
      return [
        `<figure data-rn-block="${escapeAttr(block.id)}">`,
        `<img src="${escapeAttr(safeUrl(block.src, { policy: schema.security, kind: 'image' }))}" alt="${escapeAttr(block.alt)}" loading="lazy" decoding="async">`,
        caption ? `<figcaption>${schema.renderInline(block.caption, context)}</figcaption>` : '',
        `</figure>`,
      ].join('');
    },
  });

  if (options.compile !== false) schema.compile();
  return schema;
}

export { textFromChildren as getEditorChildrenText };
