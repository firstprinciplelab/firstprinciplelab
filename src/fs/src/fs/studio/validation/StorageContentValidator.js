'use strict';

import StorageLintReport from './StorageLintReport.js';
import { array, extensionOf, parseBytes, sanitizeContentType } from '../support/index.js';
import { StorageContentRejectedError } from '../errors/StorageStudioError.js';

export class StorageContentValidator {
  validate(content = {}, policy = {}, options = {}) {
    const report = new StorageLintReport({ subject: content.filename || content.uri || 'content' });
    const size = Number(content.bytes ?? content.size ?? 0);
    const maxBytes = parseBytes(policy.maxBytes, 0);
    const minBytes = parseBytes(policy.minBytes, 0);
    const declared = sanitizeContentType(content.declaredContentType || content.contentType || '', 'application/octet-stream');
    const detected = sanitizeContentType(content.detectedContentType || content.detected?.contentType || '', declared);
    const extension = extensionOf(content.filename || content.uri || '').replace(/^\./, '');
    const allowedTypes = array(policy.allowedContentTypes).map((value) => String(value).toLowerCase());
    const deniedTypes = array(policy.deniedContentTypes).map((value) => String(value).toLowerCase());
    const allowedExtensions = array(policy.allowedExtensions).map((value) => String(value).replace(/^\./, '').toLowerCase());

    if (maxBytes > 0 && size > maxBytes) report.error('STORAGE_CONTENT_TOO_LARGE', `Content size ${size} exceeds ${maxBytes}.`, { size, maxBytes });
    if (size < minBytes) report.error('STORAGE_CONTENT_TOO_SMALL', `Content size ${size} is below ${minBytes}.`, { size, minBytes });
    if (allowedTypes.length && !matchesMime(detected, allowedTypes)) report.error('STORAGE_CONTENT_TYPE_DENIED', `Detected content type [${detected}] is not allowed.`, { detected, allowedTypes });
    if (deniedTypes.length && matchesMime(detected, deniedTypes)) report.error('STORAGE_CONTENT_TYPE_DENIED', `Detected content type [${detected}] is explicitly denied.`, { detected });
    if (allowedExtensions.length && !allowedExtensions.includes(extension)) report.error('STORAGE_EXTENSION_DENIED', `File extension [${extension || '(none)'}] is not allowed.`, { extension, allowedExtensions });
    if (policy.rejectMimeMismatch !== false && declared !== 'application/octet-stream' && detected !== declared) report.error('STORAGE_MIME_MISMATCH', `Declared content type [${declared}] differs from detected type [${detected}].`, { declared, detected });
    if (policy.rejectActiveSvg !== false && content.detected?.activeContent === true) report.error('STORAGE_ACTIVE_CONTENT', 'Active SVG/HTML content is not allowed.');
    if (content.detected?.polyglot === true) report.error('STORAGE_POLYGLOT_CONTENT', 'Polyglot content was detected.');
    report.metric('bytes', size);
    report.metric('declaredContentType', declared);
    report.metric('detectedContentType', detected);
    if (!report.ok && options.throw !== false) throw new StorageContentRejectedError('Storage content failed admission validation.', { details: report.toJSON() });
    return report;
  }
}

function matchesMime(value, patterns) {
  return patterns.some((pattern) => pattern === value || (pattern.endsWith('/*') && value.startsWith(pattern.slice(0, -1))));
}

export default StorageContentValidator;
