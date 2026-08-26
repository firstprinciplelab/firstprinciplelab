'use strict';

import {
  EditorRateLimiter,
  EditorSecurityPolicy,
  applyEditorOperationDetailed,
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';

const policy = new EditorSecurityPolicy({
  requireAuthentication: true,
  allowRawHtml: false,
  allowDataImages: false,
  limits: {
    maxBlockBytes: 256,
    maxDocumentBytes: 1024,
    maxOperationBytes: 256,
    maxBlocks: 10,
    maxMetaBytes: 256,
    maxMetaDepth: 4,
    maxMetaKeys: 20,
  },
});
const failures = [];
for (const operation of [
  () => policy.assertAuthenticated({}),
  () => policy.trustHtml('<b>unsafe</b>'),
  () => policy.assertOperation({ type: 'set_meta', meta: { huge: 'x'.repeat(1000) } }),
]) {
  try { operation(); } catch (error) { failures.push({ name: error.name, code: error.code, message: error.message }); }
}
const urls = {
  safe: policy.sanitizeUrl('https://rawnode.dev'),
  unsafe: policy.sanitizeUrl('javascript:alert(1)'),
  dataImage: policy.sanitizeUrl('data:image/png;base64,AA==', { kind: 'image' }),
};
const schema = createDefaultEditorSchema({ compile: true });
const document = createEditorDocument({ id: 'security-doc', blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'Safe' }] }] }, schema);
try {
  applyEditorOperationDetailed(document, { id: 'stale', type: 'set_title', baseVersion: 9, title: 'No' }, schema);
} catch (error) {
  failures.push({ name: error.name, code: error.code, message: error.message });
}
const limiter = new EditorRateLimiter({ enabled: true, max: 1, windowMs: 60000 });
limiter.consume('editor.document.update', { actorId: 'actor' });
try { limiter.consume('editor.document.update', { actorId: 'actor' }); } catch (error) { failures.push({ name: error.name, code: error.code, details: error.details }); }
process.stdout.write(`${JSON.stringify({ urls, failures }, null, 2)}\n`);
