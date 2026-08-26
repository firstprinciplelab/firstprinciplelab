'use strict';

import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { EditorValidationError } from '../core/EditorError.js';

export class EditorImportCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:import';
    this.signature = 'editor:import {path} {--id=} {--tenant=} {--workspace=} {--max-bytes=10485760}';
    this.description = 'Import a validated RawNode Editor JSON document.';
  }

  async handle(args = {}) {
    const inputPath = args.path || args._?.[0];
    if (!inputPath) throw new EditorValidationError('editor:import requires a path.', { code: 'EDITOR_IMPORT_PATH_REQUIRED' });
    const absolute = path.resolve(inputPath);
    const maxBytes = Math.max(1, Number(args.maxBytes || args['max-bytes']) || 10 * 1024 * 1024);
    const info = await stat(absolute);
    if (info.size > maxBytes) {
      throw new EditorValidationError('Editor import exceeds the configured byte limit.', {
        code: 'EDITOR_IMPORT_TOO_LARGE', details: { bytes: info.size, maxBytes },
      });
    }
    const parsed = JSON.parse(await readFile(absolute, 'utf8'));
    const input = parsed.document || parsed;
    const id = String(args.id || input.id || '').trim();
    if (!id) throw new EditorValidationError('Imported editor document requires an id.', { code: 'EDITOR_DOCUMENT_ID_REQUIRED' });
    const context = {
      actorId: args.actor || 'console',
      tenantId: args.tenant || args.tenantId,
      workspaceId: args.workspace || args.workspaceId,
      transport: 'console',
    };
    const engine = this.app.resolve('editor');
    const existing = await engine.get(id, { ...context, create: false, bypassCache: true });
    const document = existing
      ? (await engine.apply(id, {
          type: 'replace_document',
          baseVersion: existing.version,
          document: { ...input, id },
        }, context)).document
      : await engine.create({ ...input, id }, context);
    return { ok: true, file: absolute, documentId: document.id, version: document.version, created: !existing };
  }
}
