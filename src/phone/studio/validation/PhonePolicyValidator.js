'use strict';

import { PhonePolicyDeniedError } from '../errors/PhoneStudioError.js';

export class PhonePolicyValidator {
  async validate(rendered, policy = null, options = {}) {
    const target = policy ? { ...rendered, policy } : rendered;
    const result = await this.evaluate(target, options);
    if (!result.ok && options.throw !== false) {
      throw new PhonePolicyDeniedError('Phone message policy validation failed.', {
        details: result,
      });
    }
    return result;
  }

  async evaluate(rendered, context = {}) {
    const policy = rendered?.policy?.toJSON?.() || rendered?.policy || {};
    const decisions = [];
    const manager = context.phoneManager || null;
    const recipients = rendered?.envelope?.to || [];

    for (const recipient of recipients.length ? recipients : [null]) {
      if (policy.checkSuppression !== false) {
        await run(decisions, 'suppression', manager?.policy?.suppression || manager?.suppression, [
          'check', 'allows', 'evaluate', 'isSuppressed',
        ], [recipient, context], { invertBooleanFor: 'isSuppressed' });
      }
      if (policy.checkQuietHours !== false) {
        await run(decisions, 'quiet-hours', manager?.policy?.quietHours, [
          'check', 'allows', 'evaluate',
        ], [recipient, context]);
      }
      if (policy.checkDestination !== false) {
        await run(decisions, 'destination', manager?.policy?.destination, [
          'check', 'allows', 'evaluate',
        ], [recipient, context]);
      }
    }

    if (policy.checkTenantQuota !== false) {
      await run(decisions, 'tenant-quota', manager?.policy?.tenantQuota, [
        'check', 'allows', 'evaluate',
      ], [{
        tenantId: rendered?.tenant || context.tenant || null,
        segments: Number(rendered?.analysis?.segments || 1),
        recipients: recipients.length,
      }, context]);
    }

    if (policy.requiresConsent === true) {
      const consent = context.consent === true || context.consent?.granted === true;
      decisions.push({
        name: 'consent',
        ok: consent,
        skipped: false,
        reason: consent ? null : 'Recipient consent is required.',
      });
    }

    if (policy.requireIdempotency !== false && !rendered?.idempotencyKey) {
      decisions.push({
        name: 'idempotency',
        ok: false,
        skipped: false,
        reason: 'A stable idempotency key is required.',
      });
    }

    if (policy.requireExpiration === true && !rendered?.expiresAt) {
      decisions.push({
        name: 'expiration',
        ok: false,
        skipped: false,
        reason: 'This message category requires an expiration time.',
      });
    }

    if (rendered?.expiresAt && Date.parse(rendered.expiresAt) <= Date.now()) {
      decisions.push({
        name: 'expiration-window',
        ok: false,
        skipped: false,
        reason: 'Message has expired.',
      });
    }

    const channel = String(rendered?.channel || rendered?.envelope?.channel || 'sms').toLowerCase();
    if (Array.isArray(policy.allowedChannels) && policy.allowedChannels.length && !policy.allowedChannels.includes(channel)) {
      decisions.push({ name: 'channel', ok: false, skipped: false, reason: `Channel [${channel}] is not allowed.` });
    }

    const provider = rendered?.envelope?.provider || context.provider || null;
    if (provider && Array.isArray(policy.allowedProviders) && policy.allowedProviders.length && !policy.allowedProviders.includes(provider)) {
      decisions.push({ name: 'provider', ok: false, skipped: false, reason: `Provider [${provider}] is not allowed.` });
    }

    const environment = String(context.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
    if (Array.isArray(policy.allowedEnvironments) && policy.allowedEnvironments.length && !policy.allowedEnvironments.includes(environment)) {
      decisions.push({ name: 'environment', ok: false, skipped: false, reason: `Environment [${environment}] is not allowed.` });
    }

    const segments = Number(rendered?.analysis?.segments || 0);
    if (policy.maxSegments != null && segments > Number(policy.maxSegments)) {
      decisions.push({ name: 'segments', ok: false, skipped: false, reason: `Message requires ${segments} segments; maximum is ${policy.maxSegments}.` });
    }

    const links = rendered?.links || [];
    if (policy.allowLinks === false && links.length) {
      decisions.push({ name: 'links', ok: false, skipped: false, reason: 'Links are not allowed for this message policy.' });
    }

    const denied = decisions.filter((decision) => decision.ok === false);
    return { ok: denied.length === 0, decisions, denied };
  }
}

async function run(decisions, name, target, methods, args, options = {}) {
  if (!target) {
    decisions.push({ name, ok: true, skipped: true });
    return;
  }
  for (const method of methods) {
    if (typeof target?.[method] !== 'function') continue;
    try {
      const result = await target[method](...args);
      let ok;
      if (method === options.invertBooleanFor && typeof result === 'boolean') ok = !result;
      else if (typeof result === 'boolean') ok = result;
      else ok = result?.ok !== false && result?.allowed !== false && result?.suppressed !== true;
      decisions.push({ name, ok, method, result });
      return;
    } catch (error) {
      decisions.push({
        name,
        ok: false,
        method,
        error: { name: error.name, code: error.code || null, message: error.message },
      });
      return;
    }
  }
  decisions.push({ name, ok: true, skipped: true });
}

export default PhonePolicyValidator;
