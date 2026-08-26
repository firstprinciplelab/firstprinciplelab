'use strict';

import EditorLintReport from './EditorLintReport.js';

export class EditorPublicationValidator {
  constructor(options = {}) { this.integrity = options.integrity || null; }
  validate(snapshot, options = {}) {
    const report = new EditorLintReport({ definition: snapshot?.definitionId || null });
    if (!snapshot?.id) report.error('EDITOR_PUBLICATION_ID_MISSING', 'Publication id is required.');
    if (!snapshot?.documentId) report.error('EDITOR_PUBLICATION_DOCUMENT_MISSING', 'Publication document id is required.');
    if (!snapshot?.definitionFingerprint) report.error('EDITOR_PUBLICATION_DEFINITION_FINGERPRINT_MISSING', 'Publication definition fingerprint is required.');
    if (!snapshot?.formats?.html && !snapshot?.formats?.markdown && !snapshot?.formats?.text) report.error('EDITOR_PUBLICATION_FORMATS_EMPTY', 'Publication must include at least one rendered format.');
    if (this.integrity && snapshot?.integrity?.digest) {
      const verification = this.integrity.verify(snapshot, options);
      if (!verification.ok) report.error('EDITOR_PUBLICATION_INTEGRITY_FAILED', 'Publication integrity verification failed.', verification);
    }
    const result = report.toJSON();
    if (!result.ok && options.throw !== false) { const error = new Error('Editor publication validation failed.'); error.code = 'EDITOR_PUBLICATION_VALIDATION_FAILED'; error.details = result; throw error; }
    return Object.freeze(result);
  }
}
export default EditorPublicationValidator;
