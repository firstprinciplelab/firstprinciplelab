'use strict';

import PhoneContent from '../contracts/PhoneContent.js';
import PhoneEnvelope from '../contracts/PhoneEnvelope.js';
import PhoneMessagePolicy from '../contracts/PhoneMessagePolicy.js';

const CATEGORIES = new Set([
  'transactional',
  'verification',
  'security',
  'notification',
  'marketing',
  'operational',
]);
const CHANNELS = new Set(['sms', 'mms']);

export class PhoneDefinitionValidator {
  async validate(definition, options = {}) {
    const errors = [];
    const warnings = [];
    if (!definition || typeof definition !== 'object') {
      errors.push(issue('definition', 'Definition instance is required.'));
    }

    const envelope = PhoneEnvelope.create(await safeCall(definition, 'envelope', {}));
    const content = PhoneContent.create(await safeCall(definition, 'content', {}));
    const category = String(await safeCall(
      definition,
      'category',
      definition?.constructor?.category || 'transactional',
    )).toLowerCase();
    const policy = PhoneMessagePolicy.create(await safeCall(definition, 'policy', { category }));
    const expiresAt = await safeCall(definition, 'expiresAt', null);

    if (!CATEGORIES.has(category)) {
      errors.push(issue('category', `Unsupported message category [${category}].`));
    }
    if (!CHANNELS.has(envelope.channel || 'sms')) {
      errors.push(issue('channel', `Unsupported phone channel [${envelope.channel}].`));
    }
    if (!content.view && !content.markdown && content.text == null) {
      errors.push(issue('content', 'A view, Markdown view, or inline text is required.'));
    }
    if (category === 'verification' && !expiresAt) {
      warnings.push(issue('expiresAt', 'Verification messages should declare an expiration.'));
    }
    if (category === 'marketing' && policy.requiresConsent !== true) {
      errors.push(issue('policy.requiresConsent', 'Marketing messages must require recipient consent.'));
    }
    if (category === 'marketing' && policy.requiresOptOut !== true) {
      errors.push(issue('policy.requiresOptOut', 'Marketing messages must require opt-out instructions.'));
    }

    const result = Object.freeze({
      ok: errors.length === 0,
      errors: Object.freeze(errors),
      warnings: Object.freeze(warnings),
      category,
      channel: envelope.channel || 'sms',
    });
    if (!result.ok && options.throw !== false) {
      throw Object.assign(new Error('Phone definition validation failed.'), {
        code: 'PHONE_DEFINITION_INVALID',
        details: result,
      });
    }
    return result;
  }
}

async function safeCall(target, name, fallback) {
  try {
    const value = typeof target?.[name] === 'function'
      ? await target[name]()
      : target?.[name];
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function issue(path, message) { return { path, message }; }
export default PhoneDefinitionValidator;
