'use strict';

import { STYLE_PATCH_OPERATION_TYPES } from '../intelligence/StylePatchCompiler.js';
import { byteLength, deepFreeze } from '../intelligence/support.js';
import { StylePatchEnvelope } from './StylePatchEnvelope.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export class StylePatchValidator {
  constructor(options = {}) {
    this.maxBytes = Math.max(1024, Number(options.maxBytes || 4 * 1024 * 1024));
    this.maxOperations = Math.max(1, Number(options.maxOperations || 10_000));
    this.allowedOperations = new Set(options.allowedOperations || STYLE_PATCH_OPERATION_TYPES);
    this.requireSignature = options.requireSignature === true;
    this.clockSkewMs = Math.max(0, Number(options.clockSkewMs ?? 30_000));
  }

  validate(input, context = {}) {
    const envelope = input instanceof StylePatchEnvelope ? input : new StylePatchEnvelope(input, { maxBytes: this.maxBytes });
    const issues = [];
    if (envelope.schemaVersion !== 1) issues.push(issue('CSS_PATCH_SCHEMA_INVALID', 'Unsupported patch schema version.'));
    if (envelope.protocol !== 'rawnode.css.patch.v1') issues.push(issue('CSS_PATCH_PROTOCOL_INVALID', 'Unsupported patch protocol.'));
    if (byteLength(envelope.toJSON()) > this.maxBytes) issues.push(issue('CSS_PATCH_BYTES_EXCEEDED', 'Patch exceeds byte limit.'));
    if (envelope.operations.length > this.maxOperations) issues.push(issue('CSS_PATCH_OPERATIONS_EXCEEDED', 'Patch exceeds operation limit.'));
    if (this.requireSignature && !envelope.signature) issues.push(issue('CSS_PATCH_SIGNATURE_REQUIRED', 'Patch signature is required.'));
    if (envelope.expired(Date.now() - this.clockSkewMs)) issues.push(issue('CSS_PATCH_EXPIRED', 'Patch has expired.'));
    if (context.application && envelope.application && context.application !== envelope.application) issues.push(issue('CSS_PATCH_APPLICATION_MISMATCH', 'Patch application does not match target.'));
    if (context.tenant && envelope.tenant && context.tenant !== envelope.tenant) issues.push(issue('CSS_PATCH_TENANT_MISMATCH', 'Patch tenant does not match target.'));
    if (context.currentRevision && envelope.baseRevision && (context.currentRevision.sequence !== envelope.baseRevision.sequence || context.currentRevision.hash !== envelope.baseRevision.hash)) issues.push(issue('CSS_PATCH_BASE_REVISION_MISMATCH', 'Patch base revision does not match current revision.', { expected: context.currentRevision, actual: envelope.baseRevision }));
    for (const [index, operation] of envelope.operations.entries()) {
      if (!this.allowedOperations.has(operation.type)) issues.push(issue('CSS_PATCH_OPERATION_DENIED', `Operation '${operation.type}' is not allowed.`, { index, type: operation.type }));
      if (!operation.id) issues.push(issue('CSS_PATCH_OPERATION_ID_REQUIRED', 'Patch operation id is required.', { index }));
      scanKeys(operation, issues, `operations.${index}`);
    }
    return deepFreeze({ ok: !issues.some((entry) => entry.level === 'error'), envelope, issues });
  }
}

function issue(code, message, details = null) { return Object.freeze({ level: 'error', code, message, details }); }
function scanKeys(value, issues, path, depth = 0) { if (!value || typeof value !== 'object' || depth > 32) return; for (const [key, child] of Object.entries(value)) { if (BLOCKED_KEYS.has(key)) issues.push(issue('CSS_PATCH_DANGEROUS_KEY', `Dangerous key '${key}' is not allowed.`, { path })); else scanKeys(child, issues, `${path}.${key}`, depth + 1); } }
export default StylePatchValidator;
