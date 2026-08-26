'use strict';

import { createEditorId } from './uid.js';
import { createDefaultEditorSchema } from './Schema.js';
import { EditorValidationError } from './EditorError.js';

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function asIso(value, fallback) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === 'string' && value.trim()) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return fallback;
}

function clockNow(options = {}) {
  const value = typeof options.clock?.now === 'function' ? options.clock.now() : new Date();
  return value instanceof Date ? value.toISOString() : asIso(value, new Date().toISOString());
}

export function createEditorDocument(input = {}, schema = createDefaultEditorSchema(), options = {}) {
  const now = clockNow(options);
  return normalizeEditorDocument({
    id: input.id || options.idGenerator?.create?.('doc') || createEditorId('doc'),
    type: 'document',
    schemaVersion: input.schemaVersion || schema.version || 1,
    version: Number.isFinite(Number(input.version)) ? Number(input.version) : 0,
    title: String(input.title || 'Untitled'),
    status: String(input.status || 'draft'),
    tenantId: input.tenantId ?? options.tenantId ?? null,
    workspaceId: input.workspaceId ?? options.workspaceId ?? null,
    meta: input.meta,
    blocks: Array.isArray(input.blocks) && input.blocks.length
      ? input.blocks
      : [{ type: 'paragraph', children: [{ text: '' }] }],
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
  }, schema, options);
}

export function normalizeEditorDocument(document, schema = createDefaultEditorSchema(), options = {}) {
  const source = isPlainObject(document) ? document : {};
  const now = clockNow(options);
  const sourceSchemaVersion = Number.isFinite(Number(source.schemaVersion ?? source.schema_version))
    ? Math.max(1, Math.trunc(Number(source.schemaVersion ?? source.schema_version)))
    : 1;

  let migrationSource = source;
  let migrationApplied = [];
  if (options.migrate !== false && sourceSchemaVersion < schema.version && schema.migrations?.size) {
    const migrated = schema.migrateDocument(source, schema.version, options.context || {});
    migrationSource = migrated.document;
    migrationApplied = migrated.applied;
  }

  const blocks = Array.isArray(migrationSource.blocks)
    ? migrationSource.blocks.map((block) => schema.normalizeBlock(block))
    : [];

  const normalized = {
    id: String(migrationSource.id || migrationSource._id || options.idGenerator?.create?.('doc') || createEditorId('doc')),
    type: 'document',
    schemaVersion: Math.max(schema.version || 1, sourceSchemaVersion, Number(migrationSource.schemaVersion || 1)),
    version: Number.isFinite(Number(migrationSource.version))
      ? Math.max(0, Math.trunc(Number(migrationSource.version)))
      : 0,
    title: String(migrationSource.title || 'Untitled'),
    status: String(migrationSource.status || 'draft'),
    tenantId: migrationSource.tenantId ?? migrationSource.tenant_id ?? options.tenantId ?? null,
    workspaceId: migrationSource.workspaceId ?? migrationSource.workspace_id ?? options.workspaceId ?? null,
    meta: schema.security.sanitizeMeta(migrationSource.meta),
    blocks: blocks.length
      ? blocks
      : [schema.normalizeBlock({ type: 'paragraph', children: [{ text: '' }] })],
    createdAt: asIso(migrationSource.createdAt || migrationSource.created_at, now),
    updatedAt: asIso(migrationSource.updatedAt || migrationSource.updated_at, now),
  };

  if (schema.limits.maxTitleBytes) {
    const bytes = typeof Buffer !== 'undefined'
      ? Buffer.byteLength(normalized.title, 'utf8')
      : new TextEncoder().encode(normalized.title).byteLength;
    if (bytes > schema.limits.maxTitleBytes) {
      throw new EditorValidationError('Editor title exceeds the configured size limit.', {
        code: 'EDITOR_TITLE_TOO_LARGE',
        details: { bytes, maxBytes: schema.limits.maxTitleBytes },
      });
    }
  }

  schema.validateDocument(normalized);
  if (migrationApplied.length) {
    Object.defineProperty(normalized, '__migrations', {
      enumerable: false,
      configurable: false,
      writable: false,
      value: migrationApplied,
    });
  }
  return normalized;
}

export function cloneEditorDocument(document, schema = createDefaultEditorSchema()) {
  return normalizeEditorDocument(structuredCloneSafe(document), schema, { migrate: false });
}

function structuredCloneSafe(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

export function getEditorPlainText(document, schema = createDefaultEditorSchema()) {
  const doc = normalizeEditorDocument(document, schema);
  return doc.blocks.map((block) => schema.plainText(block)).join('\n').trim();
}

export function editorDocumentIdentity(document, context = {}) {
  return {
    documentId: String(document?.id || ''),
    tenantId: document?.tenantId ?? context.tenantId ?? null,
    workspaceId: document?.workspaceId ?? context.workspaceId ?? null,
    version: Number(document?.version || 0),
  };
}
