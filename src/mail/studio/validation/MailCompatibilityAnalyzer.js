'use strict';

const { clone } = require('../support');

/**
 * Deterministic, rule-based mail-client compatibility analysis.
 *
 * This never claims to execute external mail clients. It maps concrete markup
 * findings to documented compatibility risk buckets for CI and local review.
 */
class MailCompatibilityAnalyzer {
  analyze(rendered, lint = null) {
    const html = String(rendered?.html || '');
    const issues = Array.isArray(lint?.issues) ? lint.issues : [];
    const findings = [];

    find(findings, /display\s*:\s*(?:grid|flex)/i, html, 'MAIL_COMPAT_MODERN_LAYOUT', 'warning', ['outlook-desktop'], 'Grid and flexbox support is inconsistent in desktop Outlook.');
    find(findings, /background-image\s*:/i, html, 'MAIL_COMPAT_BACKGROUND_IMAGE', 'warning', ['outlook-desktop'], 'CSS background images may require VML fallbacks in desktop Outlook.');
    find(findings, /border-radius\s*:/i, html, 'MAIL_COMPAT_BORDER_RADIUS', 'info', ['outlook-desktop'], 'Rounded corners may render square in some desktop Outlook versions.');
    find(findings, /@media\b/i, html, 'MAIL_COMPAT_MEDIA_QUERY', 'info', ['legacy-clients'], 'Responsive media queries are ignored by some legacy clients.');
    find(findings, /position\s*:\s*(?:absolute|fixed)/i, html, 'MAIL_COMPAT_POSITIONING', 'warning', ['gmail', 'outlook-desktop', 'yahoo'], 'Absolute or fixed positioning is unreliable in email clients.');
    find(findings, /<video\b|<audio\b/i, html, 'MAIL_COMPAT_MEDIA_ELEMENT', 'warning', ['gmail', 'outlook-desktop'], 'Embedded media elements need a fallback link or image.');
    find(findings, /<svg\b/i, html, 'MAIL_COMPAT_INLINE_SVG', 'warning', ['gmail', 'outlook-desktop'], 'Inline SVG support is inconsistent; raster fallbacks are recommended.');

    for (const issue of issues) {
      if (issue.code === 'MAIL_EXTERNAL_STYLESHEET' || issue.code === 'MAIL_CSS_IMPORT') {
        findings.push({
          code: 'MAIL_COMPAT_EXTERNAL_CSS',
          level: 'warning',
          clients: ['gmail', 'outlook-desktop', 'yahoo'],
          message: 'External CSS may be stripped or ignored.',
        });
      }
    }

    const clients = {
      'apple-mail': statusFor(findings, 'apple-mail'),
      'gmail': statusFor(findings, 'gmail'),
      'outlook-web': statusFor(findings, 'outlook-web'),
      'outlook-desktop': statusFor(findings, 'outlook-desktop'),
      'yahoo': statusFor(findings, 'yahoo'),
      'legacy-clients': statusFor(findings, 'legacy-clients'),
      'plain-text': rendered?.text ? 'pass' : 'warning',
    };

    return {
      ok: !findings.some((finding) => finding.level === 'error'),
      methodology: 'deterministic-rule-analysis',
      note: 'This report does not launch or emulate external mail clients.',
      clients,
      findings: clone(findings),
    };
  }
}

function find(output, pattern, source, code, level, clients, message) {
  if (pattern.test(source)) output.push({ code, level, clients, message });
}
function statusFor(findings, client) {
  const relevant = findings.filter((finding) => finding.clients.includes(client));
  if (relevant.some((finding) => finding.level === 'error')) return 'fail';
  if (relevant.some((finding) => finding.level === 'warning')) return 'warning';
  return 'pass';
}

module.exports = MailCompatibilityAnalyzer;
module.exports.MailCompatibilityAnalyzer = MailCompatibilityAnalyzer;
