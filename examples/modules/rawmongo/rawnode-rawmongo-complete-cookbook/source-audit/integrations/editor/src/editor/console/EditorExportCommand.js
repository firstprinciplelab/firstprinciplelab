'use strict';

import path from 'node:path';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { createEditorId } from '../core/uid.js';

async function atomicWrite(file, data) {
  const absolute = path.resolve(file);
  await mkdir(path.dirname(absolute), { recursive: true });
  const temporary = `${absolute}.${createEditorId('tmp')}`;
  await writeFile(temporary, data, 'utf8');
  await rename(temporary, absolute);
  return absolute;
}

export class EditorExportCommand {
  constructor(app) {
    this.app = app;
    this.name = 'editor:export';
    this.signature = 'editor:export {id} {--format=json} {--path=} {--tenant=} {--workspace=}';
    this.description = 'Export an editor document as JSON, HTML, text, or Markdown.';
  }

  async handle(args = {}) {
    const id = args.id || args._?.[0];
    const format = String(args.format || 'json').toLowerCase();
    const context = {
      actorId: args.actor || 'console',
      tenantId: args.tenant || args.tenantId,
      workspaceId: args.workspace || args.workspaceId,
      transport: 'console',
    };
    const engine = this.app.resolve('editor');
    const document = await engine.get(id, { ...context, create: false, bypassCache: true });
    if (!document) return { ok: false, found: false, documentId: id };

    let output;
    let extension;
    if (format === 'html') { output = await engine.renderHtml(document, context); extension = 'html'; }
    else if (format === 'text' || format === 'txt') { output = await engine.plainText(document, context); extension = 'txt'; }
    else if (format === 'markdown' || format === 'md') { output = await engine.render(document, 'markdown', context); extension = 'md'; }
    else if (format === 'json') { output = JSON.stringify(document, null, 2); extension = 'json'; }
    else throw new Error(`Unsupported editor export format "${format}".`);

    const requestedPath = args.path || args.output;
    if (!requestedPath) return { ok: true, documentId: id, format, bytes: Buffer.byteLength(output), output };
    const file = await atomicWrite(requestedPath.endsWith(`.${extension}`) ? requestedPath : `${requestedPath}.${extension}`, output);
    return { ok: true, documentId: id, format, bytes: Buffer.byteLength(output), file };
  }
}
