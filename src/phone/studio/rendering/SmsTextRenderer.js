'use strict';
import PhoneTextNormalizer from './PhoneTextNormalizer.js';
export class SmsTextRenderer {
  constructor(options = {}) { this.normalizer = options.normalizer || new PhoneTextNormalizer(options); }
  render(value, options = {}) { return this.normalizer.normalize(value, options); }
}
export default SmsTextRenderer;
