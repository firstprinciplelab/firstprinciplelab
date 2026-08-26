'use strict';

import {
  EditorController,
  EditorInputError,
  editorContextFromRequest,
  sendEditorError,
  sendJson,
} from 'rawnode/editor';

export class DocumentationEditorController extends EditorController {
  async publish(req, res) {
    const context = editorContextFromRequest(req, this.config);
    try {
      const id = String(req?.params?.id || '');
      if (!id) throw new EditorInputError('Document id is required.', { code: 'EDITOR_DOCUMENT_ID_REQUIRED' });
      const document = await this.engine().get(id, { context, create: false });
      await this.engine().authorizer.authorize('editor.document.publish', document, context);
      const saved = await this.engine().save({ ...document, status: 'published' }, {
        ...context,
        expectedVersion: document.version,
      });
      return sendJson(res, 200, { ok: true, document: saved });
    } catch (error) {
      return sendEditorError(res, error, {
        requestId: context.requestId,
        exposeInternal: process.env.NODE_ENV !== 'production',
      });
    }
  }
}
