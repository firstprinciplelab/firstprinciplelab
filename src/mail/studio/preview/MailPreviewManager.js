'use strict';

const { mkdir } = require('node:fs/promises');
const path = require('node:path');
const { atomicWrite, clone, ensureInside, kebab, stableStringify } = require('../support');

class MailPreviewManager {
  constructor(options = {}) {
    this.renderer = options.renderer;
    this.mailManager = options.mailManager || null;
    this.root = path.resolve(options.root || process.cwd());
    this.outputPath = path.resolve(this.root, options.outputPath || 'storage/framework/mail/previews');
    ensureInside(this.root, this.outputPath, 'mail preview directory');
  }

  async render(mailable, options = {}) { return await this.renderer.render(mailable, options); }

  async preview(mailable, options = {}) {
    const rendered = await this.render(mailable, options);
    const story = kebab(options.story || 'default');
    const name = kebab(rendered.mailable || rendered.id || 'mail');
    const variant = [options.locale || rendered.locale, options.theme || rendered.theme, options.tenant || rendered.tenant]
      .filter(Boolean).map(kebab).join('-') || 'default';
    const baseOutput = options.output
      ? ensureInside(this.root, path.resolve(this.root, String(options.output)), 'mail preview output root')
      : this.outputPath;
    const directory = ensureInside(baseOutput, path.join(baseOutput, name, story, variant), 'mail preview output');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const mime = await this._mime(rendered, options);
    const report = options.report || null;
    await Promise.all([
      atomicWrite(path.join(directory, 'message.html'), rendered.html, { mode: 0o600 }),
      atomicWrite(path.join(directory, 'message.txt'), rendered.text, { mode: 0o600 }),
      atomicWrite(path.join(directory, 'message.eml'), mime, { mode: 0o600 }),
      atomicWrite(path.join(directory, 'envelope.json'), `${stableStringify(rendered.toMessage({ html: undefined, text: undefined, attachments: undefined }), 2)}\n`, { mode: 0o600 }),
      atomicWrite(path.join(directory, 'variables.json'), `${stableStringify({ contract: rendered.contract?.toJSON?.() || null, validation: rendered.variableValidation }, 2)}\n`, { mode: 0o600 }),
      atomicWrite(path.join(directory, 'report.json'), `${stableStringify({ render: rendered.toJSON(), lint: report?.toJSON?.() || report || null }, 2)}\n`, { mode: 0o600 }),
    ]);
    const relativeDirectory = path.relative(this.root, directory).split(path.sep).join('/');
    const relativeFile = (name) => path.posix.join(relativeDirectory, name);
    return {
      ok: true,
      mailable: rendered.mailable,
      story,
      variant,
      directory: relativeDirectory,
      files: {
        html: relativeFile('message.html'),
        text: relativeFile('message.txt'),
        mime: relativeFile('message.eml'),
        envelope: relativeFile('envelope.json'),
        variables: relativeFile('variables.json'),
        report: relativeFile('report.json'),
      },
      render: rendered.toJSON(),
    };
  }

  async matrix(mailableFactory, options = {}) {
    const stories = options.stories || ['default'];
    const locales = options.locales || [null];
    const themes = options.themes || [null];
    const tenants = options.tenants || [null];
    const output = [];
    for (const story of stories) for (const locale of locales) for (const theme of themes) for (const tenant of tenants) {
      const mailable = typeof mailableFactory === 'function' ? await mailableFactory({ story, locale, theme, tenant }) : mailableFactory;
      output.push(await this.preview(mailable, { ...options, story, locale, theme, tenant }));
      if ((output.length & 7) === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    return { ok: output.every((item) => item.ok), count: output.length, previews: output };
  }

  async _mime(rendered, options = {}) {
    const message = rendered.toMessage();
    if (this.mailManager) {
      try {
        await this.mailManager.ready?.({ queueAutoStart: false });
        const builder = this.mailManager.builder?.(options.provider || 'debug');
        if (builder) {
          applyMessage(builder, message);
          const preview = await builder.preview?.();
          if (preview?.mime) return Buffer.from(preview.mime);
        }
      } catch {
        // A deterministic fallback remains available even when a provider cannot
        // produce a preview in the current environment.
      }
    }
    return Buffer.from(fallbackMime(message, rendered.hash), 'utf8');
  }
}

function applyMessage(builder, message) {
  if (message.from) builder.from?.(message.from, message.fromName);
  if (message.replyTo) builder.replyTo?.(message.replyTo);
  for (const value of [].concat(message.to || [])) builder.to?.(value);
  for (const value of [].concat(message.cc || [])) builder.cc?.(value);
  for (const value of [].concat(message.bcc || [])) builder.bcc?.(value);
  builder.subject?.(message.subject || '');
  if (message.html) builder.html?.(message.html);
  if (message.text) builder.text?.(message.text);
  if (message.headers) builder.headers?.(message.headers);
  for (const tag of [].concat(message.tags || [])) builder.tag?.(tag);
  if (message.metadata) builder.metadata?.(message.metadata);
  if (message.listUnsubscribe) {
    const value = message.listUnsubscribe;
    if (typeof value === 'string') builder.listUnsubscribe?.(value);
    else builder.listUnsubscribe?.(value.mailto || value.email || value.url, value.url, value.post);
  }
  for (const attachment of [].concat(message.attachments || [])) {
    if (attachment?.stream) builder.attachStream?.(attachment.filename || attachment.name || 'attachment', attachment.stream, attachment.contentType, attachment);
    else if (attachment?.path) builder.attachFile?.(attachment.path, attachment.contentType, attachment);
    else if (builder._msg?.attachments) builder._msg.attachments.push(attachment);
  }
  return builder;
}

function fallbackMime(message, seed = '') {
  const boundary = `rawnode-mail-${String(seed || 'preview').slice(0, 24)}`;
  const headers = [
    `From: ${message.from || 'no-reply@localhost'}`,
    `To: ${[].concat(message.to || []).join(', ')}`,
    `Subject: ${sanitizeHeader(message.subject || '')}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    message.text || '',
    `--${boundary}`,
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    message.html || '',
    `--${boundary}--`,
    '',
  ];
  return headers.join('\r\n');
}
function sanitizeHeader(value) { return String(value || '').replace(/[\r\n]+/g, ' ').trim(); }

module.exports = MailPreviewManager;
module.exports.MailPreviewManager = MailPreviewManager;
module.exports.applyMessage = applyMessage;
