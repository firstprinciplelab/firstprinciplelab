'use strict';

export class DocumentInspector {
  inspect(buffer, detected = {}) {
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    const contentType = detected.contentType || null;
    if (contentType === 'application/pdf') {
      const text = bytes.subarray(0, Math.min(bytes.length, 128 * 1024)).toString('latin1');
      const version = text.match(/^%PDF-(\d\.\d)/)?.[1] || null;
      const encrypted = /\/Encrypt\b/.test(text);
      const linearized = /\/Linearized\b/.test(text.slice(0, 2048));
      return Object.freeze({ kind: 'document', format: 'pdf', contentType, version, encrypted, linearized, pages: null });
    }
    if (contentType === 'application/zip') return Object.freeze({ kind: 'archive', format: 'zip', contentType, entries: null, requiresArchiveInspector: true });
    if (detected.text) return Object.freeze({ kind: 'document', format: contentType, contentType, text: true, linesSampled: bytes.subarray(0, Math.min(bytes.length, 64 * 1024)).toString('utf8').split(/\r?\n/).length });
    return Object.freeze({ kind: 'document', format: contentType, contentType });
  }
}
export default DocumentInspector;
