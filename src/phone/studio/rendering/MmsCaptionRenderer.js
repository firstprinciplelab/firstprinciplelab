'use strict';
import PhoneTextNormalizer from './PhoneTextNormalizer.js';
export class MmsCaptionRenderer {
  constructor(options = {}) { this.normalizer = options.normalizer || new PhoneTextNormalizer(options); this.maxBytes = Number(options.maxBytes) || 8 * 1024; }
  render(value, options = {}) { return this.normalizer.normalize(value, { maxBytes: options.maxBytes || this.maxBytes, ...options }); }
}
export default MmsCaptionRenderer;
