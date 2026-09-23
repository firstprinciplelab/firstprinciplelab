'use strict';

import { FileValidationError } from '../Errors/FileErrors.js';

export const CLASSIFICATION_RANK = Object.freeze({
  PUBLIC: 0,
  INTERNAL: 1,
  RESTRICTED: 2,
  CONFIDENTIAL: 3,
  CLIENT_CONFIDENTIAL: 4,
  PERSONAL_DATA: 5,
  SECURITY_SENSITIVE: 6,
  HIGHLY_RESTRICTED: 7,
});

export class FileClassificationPolicy {
  constructor(options = {}) {
    this.defaultClassification = String(options.default || 'CLIENT_CONFIDENTIAL').toUpperCase();
    this.clientShareable = new Set((options.clientShareable || ['PUBLIC', 'CLIENT_CONFIDENTIAL'])
      .map((value) => String(value).toUpperCase()));
  }

  normalize(value = null) {
    const classification = String(value || this.defaultClassification).toUpperCase();
    if (!(classification in CLASSIFICATION_RANK)) {
      throw new FileValidationError(`Unknown file classification '${classification}'.`);
    }
    return classification;
  }

  assertClientShareable(value) {
    const classification = this.normalize(value);
    if (!this.clientShareable.has(classification)) {
      throw new FileValidationError(
        `Classification '${classification}' is not eligible for Client Portal sharing.`,
        { code: 'FILE_CLASSIFICATION_NOT_SHAREABLE' },
      );
    }
    return classification;
  }
}

export default FileClassificationPolicy;
