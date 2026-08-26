'use strict';

import { PhoneTemplateValidationError } from '../errors/PhoneStudioError.js';
import { hasUnsafeControlCharacters } from '../support/index.js';
import PhoneLinkValidator from './PhoneLinkValidator.js';

export class PhoneTemplateValidator {
  constructor(options = {}) {
    this.maxBytes = Number.isSafeInteger(options.maxBytes) ? options.maxBytes : 64 * 1024;
    this.defaultMaxSegments = Number.isSafeInteger(options.maxSegments) ? options.maxSegments : 6;
    this.links = options.links || new PhoneLinkValidator(options.linkOptions || {});
  }

  validate(rendered, options = {}) {
    const text = String(rendered?.text ?? rendered ?? '');
    const analysis = rendered?.analysis || rendered?.segments || {};
    const policy = rendered?.policy?.toJSON?.() || rendered?.policy || {};
    const errors = [];
    const warnings = [];
    const bytes = Buffer.byteLength(text);

    if (!text.trim()) errors.push(issue('PHONE_MESSAGE_EMPTY', 'Rendered phone message is empty.'));
    if (bytes > (options.maxBytes || this.maxBytes)) {
      errors.push(issue('PHONE_MESSAGE_BYTES_EXCEEDED', `Rendered message is ${bytes} bytes.`));
    }
    if (hasUnsafeControlCharacters(text)) {
      errors.push(issue('PHONE_CONTROL_CHARACTER_REJECTED', 'Rendered message contains forbidden control characters.'));
    }

    // A definition may tighten a global limit, but it may never loosen one.
    // The smallest configured positive limit is therefore authoritative.
    const segmentLimit = minimumPositiveInteger([
      options.maxSegments,
      policy.maxSegments,
      this.defaultMaxSegments,
    ], this.defaultMaxSegments);
    if (Number(analysis.segments || 0) > segmentLimit) {
      errors.push(issue(
        'PHONE_SEGMENT_LIMIT_EXCEEDED',
        `Rendered message requires ${analysis.segments} segments; limit is ${segmentLimit}.`,
      ));
    }

    const linkReport = this.links.inspect(text, options.links || {});
    errors.push(...(linkReport.errors || []));
    warnings.push(...(linkReport.warnings || []));

    const category = String(rendered?.category || policy.category || '').toLowerCase();
    const requireOptOut = policy.requiresOptOut ?? policy.requireOptOut;
    if (category === 'marketing' && requireOptOut !== false && !/\b(?:STOP|unsubscribe|opt\s*out)\b/i.test(text)) {
      errors.push(issue('PHONE_OPT_OUT_REQUIRED', 'Marketing message must contain opt-out instructions.'));
    }

    const result = {
      ok: errors.length === 0,
      errors,
      warnings,
      bytes,
      links: linkReport.links || [],
      analysis,
      segmentLimit,
    };
    if (!result.ok && options.throw !== false) {
      throw new PhoneTemplateValidationError('Phone template validation failed.', { details: result });
    }
    return result;
  }
}

function minimumPositiveInteger(values, fallback) {
  const normalized = values
    .map((value) => Number(value))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  return normalized.length ? Math.min(...normalized) : fallback;
}

function issue(code, message) { return { code, message }; }
export default PhoneTemplateValidator;
