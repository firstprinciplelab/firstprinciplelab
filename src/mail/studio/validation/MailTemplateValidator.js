'use strict';

const MailLintReport = require('./MailLintReport');
const { byteLength, validateUrl } = require('../support');

class MailTemplateValidator {
  constructor(options = {}) {
    this.maxHtmlBytes = Number.isSafeInteger(options.maxHtmlBytes) ? options.maxHtmlBytes : 1024 * 1024;
    this.maxTextBytes = Number.isSafeInteger(options.maxTextBytes) ? options.maxTextBytes : 512 * 1024;
    this.maxSubjectBytes = Number.isSafeInteger(options.maxSubjectBytes) ? options.maxSubjectBytes : 998;
    this.maxRemoteAssets = Number.isSafeInteger(options.maxRemoteAssets) ? options.maxRemoteAssets : 64;
    this.requireText = options.requireText !== false;
    this.requireAlt = options.requireAlt !== false;
  }

  validate(rendered, options = {}) {
    const report = new MailLintReport({ mailable: rendered?.mailable || options.mailable });
    const html = String(rendered?.html || '');
    const text = String(rendered?.text || '');
    const subject = String(rendered?.subject || '');
    const preheader = String(rendered?.preheader || '');

    if (!subject.trim()) report.error('MAIL_SUBJECT_MISSING', 'A mail subject is required.');
    if (byteLength(subject) > this.maxSubjectBytes) report.error('MAIL_SUBJECT_TOO_LARGE', `Subject exceeds ${this.maxSubjectBytes} bytes.`);
    if (!html.trim() && !text.trim()) report.error('MAIL_CONTENT_MISSING', 'HTML or plain-text content is required.');
    if (this.requireText && html.trim() && !text.trim()) report.warn('MAIL_TEXT_MISSING', 'A plain-text alternative should be provided.');
    if (!preheader.trim()) report.warn('MAIL_PREHEADER_MISSING', 'A preheader improves inbox preview quality.');
    if (byteLength(html) > this.maxHtmlBytes) report.error('MAIL_HTML_TOO_LARGE', `HTML exceeds ${this.maxHtmlBytes} bytes.`);
    if (byteLength(text) > this.maxTextBytes) report.error('MAIL_TEXT_TOO_LARGE', `Plain text exceeds ${this.maxTextBytes} bytes.`);

    if (/<script\b/i.test(html)) report.error('MAIL_SCRIPT_FORBIDDEN', 'Email HTML must not contain script elements.');
    if (/\son\w+\s*=/i.test(html)) report.error('MAIL_INLINE_HANDLER_FORBIDDEN', 'Email HTML must not contain inline event handlers.');
    if (/(?:javascript|vbscript|file|filesystem|blob):/i.test(html)) report.error('MAIL_UNSAFE_PROTOCOL', 'Email HTML contains an unsafe URL protocol.');
    if (/<iframe\b|<object\b|<embed\b/i.test(html)) report.error('MAIL_EMBED_FORBIDDEN', 'Email HTML contains unsupported embedded content.');
    if (/<form\b/i.test(html)) report.warn('MAIL_FORM_UNSUPPORTED', 'Forms are not consistently supported by mail clients.');
    if (/position\s*:\s*fixed/i.test(html)) report.warn('MAIL_CSS_POSITION_FIXED', 'position: fixed is poorly supported in email clients.');
    if (/@import\s+/i.test(html)) report.warn('MAIL_CSS_IMPORT', 'CSS @import is unreliable in mail clients.');
    if (/<link\b[^>]*rel=["']?stylesheet/i.test(html)) report.warn('MAIL_EXTERNAL_STYLESHEET', 'External stylesheets are unreliable in email clients.');

    const images = Array.from(html.matchAll(/<img\b([^>]*)>/gi));
    let missingAlt = 0;
    let remoteAssets = 0;
    for (const image of images) {
      const attrs = image[1] || '';
      if (this.requireAlt && !/\balt\s*=\s*(["']).*?\1/i.test(attrs)) missingAlt += 1;
      const src = attrs.match(/\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2];
      if (src && /^https?:\/\//i.test(src)) remoteAssets += 1;
      if (src && !validateUrl(src)) report.error('MAIL_IMAGE_URL_INVALID', `Image source uses an unsupported URL: ${src}`);
    }
    if (missingAlt) report.warn('MAIL_IMAGE_ALT_MISSING', `${missingAlt} image(s) do not declare alt text.`, { count: missingAlt });
    if (remoteAssets > this.maxRemoteAssets) report.warn('MAIL_REMOTE_ASSETS_HIGH', `Email contains ${remoteAssets} remote assets.`, { count: remoteAssets });

    const links = Array.from(html.matchAll(/<a\b[^>]*href\s*=\s*(["'])(.*?)\1/gi)).map((match) => match[2]);
    for (const href of links) if (!validateUrl(href)) report.error('MAIL_LINK_URL_INVALID', `Link uses an unsupported URL: ${href}`);

    report.metrics = {
      htmlBytes: byteLength(html),
      textBytes: byteLength(text),
      subjectBytes: byteLength(subject),
      images: images.length,
      missingAlt,
      links: links.length,
      remoteAssets,
    };
    return report;
  }
}

module.exports = MailTemplateValidator;
module.exports.MailTemplateValidator = MailTemplateValidator;
