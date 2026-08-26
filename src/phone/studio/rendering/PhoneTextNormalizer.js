'use strict';

import { PhoneTemplateValidationError } from '../errors/PhoneStudioError.js';
import { byteLength, detectControlCharacters, normalizeText } from '../support/index.js';

const BIDI = /[\u202A-\u202E\u2066-\u2069]/u;
const ZERO_WIDTH = /[\u200B\u200C\u200D\u2060\uFEFF]/gu;

export class PhoneTextNormalizer {
  constructor(options = {}) {
    this.unicodeForm = options.unicodeForm || 'NFC';
    this.rejectBidi = options.rejectBidi !== false;
    this.rejectControls = options.rejectControls !== false;
    this.removeZeroWidth = options.removeZeroWidth !== false;
    this.maxBytes = Number.isSafeInteger(options.maxBytes) ? options.maxBytes : 64 * 1024;
  }

  normalize(input, options = {}) {
    let text = String(input ?? '');
    if (this.rejectControls && detectControlCharacters(text).length) {
      throw new PhoneTemplateValidationError('Phone message contains forbidden control characters.', { code: 'PHONE_CONTROL_CHARACTERS' });
    }
    if (this.rejectBidi && BIDI.test(text)) {
      throw new PhoneTemplateValidationError('Phone message contains bidirectional control characters.', { code: 'PHONE_BIDI_CONTROL' });
    }
    if (this.removeZeroWidth || options.removeZeroWidth === true) text = text.replace(ZERO_WIDTH, '');
    text = normalizeText(text, { unicodeForm: options.unicodeForm || this.unicodeForm, trim: options.trim !== false });
    text = text.replace(/[ \t]{2,}/g, ' ');
    const maxBytes = options.maxBytes || this.maxBytes;
    if (byteLength(text) > maxBytes) throw new PhoneTemplateValidationError(`Phone message exceeds ${maxBytes} bytes.`, { code: 'PHONE_BODY_TOO_LARGE' });
    return text;
  }
}

export default PhoneTextNormalizer;
