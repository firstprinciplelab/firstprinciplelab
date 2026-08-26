'use strict';

import PaymentLintReport from './PaymentLintReport.js';

const DANGEROUS = [
  ['PAYMENT_VIEW_SCRIPT', /<script\b/i, 'Payment views must not contain scripts.'],
  ['PAYMENT_VIEW_INLINE_EVENT', /\son[a-z]+\s*=/i, 'Payment views must not contain inline event handlers.'],
  ['PAYMENT_VIEW_JAVASCRIPT_URL', /(?:href|src)\s*=\s*["']\s*javascript:/i, 'Payment views must not contain javascript: URLs.'],
  ['PAYMENT_VIEW_EMBED', /<(?:iframe|object|embed)\b/i, 'Payment views must not embed active external documents.'],
];

export class PaymentViewValidator {
  constructor(options = {}) {
    this.maxHtmlBytes = options.maxHtmlBytes || 2 * 1024 * 1024;
    this.maxTextBytes = options.maxTextBytes || 1024 * 1024;
    this.requireText = options.requireText !== false;
  }

  validate(rendered, options = {}) {
    const report = new PaymentLintReport({ definition: rendered?.definition || rendered?.receiptDefinition || null });
    const html = String(rendered?.html || '');
    const text = String(rendered?.text || '');
    if (!html) report.error('PAYMENT_VIEW_HTML_MISSING', 'Rendered receipt HTML is empty.');
    if (this.requireText && !text) report.error('PAYMENT_VIEW_TEXT_MISSING', 'Rendered receipt text is empty.');
    if (Buffer.byteLength(html) > (options.maxHtmlBytes || this.maxHtmlBytes)) report.error('PAYMENT_VIEW_HTML_TOO_LARGE', 'Rendered receipt HTML exceeds the configured limit.');
    if (Buffer.byteLength(text) > (options.maxTextBytes || this.maxTextBytes)) report.error('PAYMENT_VIEW_TEXT_TOO_LARGE', 'Rendered receipt text exceeds the configured limit.');
    for (const [code, pattern, message] of DANGEROUS) if (pattern.test(html)) report.error(code, message);
    if (/<img\b(?![^>]*\balt=)/i.test(html)) report.warn('PAYMENT_VIEW_IMAGE_ALT_MISSING', 'At least one receipt image is missing alt text.');
    if (/http:\/\//i.test(html)) report.warn('PAYMENT_VIEW_INSECURE_RESOURCE', 'Receipt HTML contains an insecure HTTP resource.');
    if (!rendered?.receipt?.integrity?.digest) report.warn('PAYMENT_RECEIPT_INTEGRITY_MISSING', 'Rendered receipt has no integrity digest.');
    return report.toJSON();
  }
}
export default PaymentViewValidator;
