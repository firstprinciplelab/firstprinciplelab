'use strict';

const { performance } = require('node:perf_hooks');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const MailEnvelope = require('../contracts/MailEnvelope');
const MailContent = require('../contracts/MailContent');
const MailVariableContract = require('../contracts/MailVariableContract');
const MailVariableValidator = require('../validation/MailVariableValidator');
const MailTextRenderer = require('./MailTextRenderer');
const MailCssInliner = require('./MailCssInliner');
const MailRenderResult = require('./MailRenderResult');
const {
  array,
  clone,
  deepMerge,
  ensureInside,
  exists,
  isPlainObject,
  kebab,
  normalizeRelative,
  sha256,
  stripHtml,
} = require('../support');

class MailViewRenderer {
  constructor(options = {}) {
    this.view = options.view || null;
    this.events = options.events || null;
    this.logger = options.logger || null;
    this.root = path.resolve(options.root || process.cwd());
    this.viewsPath = path.resolve(this.root, options.viewsPath || 'resources/views/mail');
    this.cachePath = path.resolve(this.root, options.cachePath || 'storage/framework/mail/cache');
    this.namespace = options.namespace || 'mail';
    this.strict = options.strict !== false;
    this.textFallback = options.textFallback !== false;
    this.maxHtmlBytes = Number.isSafeInteger(options.maxHtmlBytes) ? options.maxHtmlBytes : 1024 * 1024;
    this.maxTextBytes = Number.isSafeInteger(options.maxTextBytes) ? options.maxTextBytes : 512 * 1024;
    this.maxRenderMs = Number.isSafeInteger(options.maxRenderMs) ? options.maxRenderMs : 15_000;
    this.variableValidator = options.variableValidator || new MailVariableValidator(options.variables || {});
    this.textRenderer = options.textRenderer || new MailTextRenderer(options.text || {});
    this.cssInliner = options.cssInliner || new MailCssInliner(options.css || {});
    this.inlineCss = options.inlineCss === true;
    this.wrapDocument = options.wrapDocument !== false;
    this.defaults = Object.freeze({
      fromAddress: options.defaults?.fromAddress || options.fromAddress || null,
      fromName: options.defaults?.fromName || options.fromName || null,
    });
    this._registerNamespace();
  }

  setView(view) {
    this.view = view;
    this._registerNamespace();
    return this;
  }

  async render(mailable, options = {}) {
    const started = performance.now();
    await this._dispatch('mail:rendering', eventPayload(mailable, options));
    const context = await resolveMailableContext(mailable, options);
    const data = deepMerge({}, context.data, options.data || {});
    const contract = MailVariableContract.create(context.contract || {});
    const variableValidation = await this.variableValidator.validate(data, contract, {
      throw: options.throwVariables !== false,
      unknown: options.unknownVariables,
      maxBytes: options.maxVariableBytes,
    });
    const renderData = variableValidation.data;
    const content = MailContent.create(context.content || {});
    const envelopeInput = { ...(context.envelope || {}) };
    if (!envelopeInput.from && this.defaults.fromAddress) envelopeInput.from = this.defaults.fromAddress;
    if (!envelopeInput.fromName && this.defaults.fromName) envelopeInput.fromName = this.defaults.fromName;
    const envelope = MailEnvelope.create(envelopeInput);
    const warnings = [...variableValidation.warnings];

    let markdown = null;
    let subject = content.subject ?? envelope.subject ?? '';
    let preheader = content.preheader ?? '';
    let html = content.html == null ? '' : String(content.html);
    let text = content.text == null ? '' : String(content.text);

    if (content.subjectView) subject = await this._renderScalarView(content.subjectView, renderData, content.renderOptions);
    if (content.preheaderView) preheader = await this._renderScalarView(content.preheaderView, renderData, content.renderOptions);

    if (content.markdown) {
      markdown = await this._renderMarkdown(content.markdown, renderData, {
        ...content.markdownOptions,
        locale: context.locale,
        theme: context.theme,
        tenant: context.tenant,
      });
      if (!html) html = markdown.html || '';
      if (!text) text = markdown.markdown || '';
      if (!subject) subject = markdown.meta?.subject || markdown.title || '';
      if (!preheader) preheader = markdown.meta?.preheader || '';
    }

    if (content.view) html = await this._renderView(content.view, renderData, content.renderOptions);
    if (content.textView) text = await this._renderView(content.textView, renderData, content.renderOptions);

    if (!text && (content.textFallback || this.textFallback) && html) text = this.textRenderer.render(html, options.text || {});
    if (!html && text) html = `<pre style="white-space:pre-wrap;font-family:system-ui,sans-serif">${escapeHtml(text)}</pre>`;

    if (content.layout && html) html = await this._renderLayout(content.layout, html, { ...renderData, subject, preheader }, content.renderOptions);
    if (this.wrapDocument && html && !/<html\b/i.test(html)) html = wrapEmailDocument(html, { subject, preheader, locale: context.locale });
    else if (preheader && html && !html.includes('data-rawnode-mail-preheader')) html = `${hiddenPreheader(preheader)}${html}`;

    if (options.inlineCss === true || (options.inlineCss !== false && this.inlineCss)) {
      const inline = this.cssInliner.inline(html, options.css || {});
      html = inline.html;
      for (const selector of inline.unsupported) warnings.push({ code: 'MAIL_CSS_SELECTOR_UNSUPPORTED', path: selector, message: 'Selector was retained in the style block.' });
    }

    if (Buffer.byteLength(html) > (options.maxHtmlBytes || this.maxHtmlBytes)) throw new RangeError(`Rendered mail HTML exceeds ${options.maxHtmlBytes || this.maxHtmlBytes} bytes.`);
    if (Buffer.byteLength(text) > (options.maxTextBytes || this.maxTextBytes)) throw new RangeError(`Rendered mail text exceeds ${options.maxTextBytes || this.maxTextBytes} bytes.`);

    const result = new MailRenderResult({
      mailable: context.name || mailable?.constructor?.name || null,
      id: context.id || kebab(String(context.name || '').replace(/Mail$/, '')),
      category: context.category || 'transactional',
      envelope,
      subject: normalizeScalar(subject),
      preheader: normalizeScalar(preheader),
      html,
      text: normalizeText(text),
      data: renderData,
      attachments: array(context.attachments),
      metadata: { ...(context.metadata || {}), ...(options.metadata || {}) },
      tags: [...array(context.tags), ...array(options.tags)],
      contract,
      variableValidation,
      markdown,
      locale: options.locale ?? context.locale,
      theme: options.theme ?? context.theme,
      tenant: options.tenant ?? context.tenant,
      expiresAt: context.expiresAt || envelope.expiresAt || null,
      idempotencyKey: context.idempotencyKey || envelope.idempotencyKey || null,
      tracking: context.tracking || {},
      retention: context.retention || {},
      durationMs: performance.now() - started,
      warnings,
    });

    await this._dispatch('mail:rendered', {
      ...eventPayload(mailable, options),
      mailable: result.mailable,
      category: result.category,
      durationMs: result.durationMs,
      htmlBytes: Buffer.byteLength(result.html),
      textBytes: Buffer.byteLength(result.text),
      hash: result.hash,
    });
    return result;
  }

  async _renderView(reference, data, options = {}) {
    this._assertView();
    const normalized = normalizeViewReference(reference, this.namespace);
    return await withDeadline(this.view.render(normalized, data, {
      ...(isPlainObject(options) ? options : {}),
      target: 'ssr',
      hydrate: false,
    }), this.maxRenderMs, `Rendering mail view [${normalized}]`);
  }

  async _renderScalarView(reference, data, options = {}) {
    const output = await this._renderView(reference, data, options);
    return normalizeScalar(stripHtml(output));
  }

  async _renderLayout(reference, html, data, options = {}) {
    const trusted = typeof this.view?.security?.trust === 'function'
      ? this.view.security.trust(html, { source: 'rawnode-mail-studio' })
      : Object.assign(new String(html), { __rnSafeHtml: 1 });
    return await this._renderView(reference, { ...data, content: trusted, mail_content: trusted }, options);
  }

  async _renderMarkdown(reference, data, options = {}) {
    this._assertView();
    const resolved = await this._resolveMarkdownReference(reference);
    return await withDeadline(this.view.compileMarkdown(resolved, data, {
      ...options,
      components: options.components !== false,
      componentRenderOpts: { target: 'ssr', hydrate: false, ...(options.componentRenderOpts || {}) },
    }), this.maxRenderMs, `Rendering mail Markdown [${resolved}]`);
  }

  async _resolveMarkdownReference(reference) {
    const value = isPlainObject(reference) ? (reference.view || reference.name || reference.source || '') : reference;
    const text = String(value || '');
    if (!text.trim()) throw new TypeError('Markdown mail content requires a view name or source.');
    if (looksLikeMarkdownSource(text) || (isPlainObject(reference) && reference.source != null)) {
      const source = isPlainObject(reference) && reference.source != null ? String(reference.source) : text;
      await mkdir(path.join(this.cachePath, 'inline'), { recursive: true });
      const file = ensureInside(this.cachePath, path.join(this.cachePath, 'inline', `${sha256(source)}.md`), 'inline mail Markdown');
      if (!await exists(file)) await writeFile(file, source, 'utf8');
      return file;
    }
    let relative = text.replace(new RegExp(`^${escapeRegExp(this.namespace)}::`), '').replace(/\\/g, '/');
    if (!relative.includes('/') && !relative.toLowerCase().endsWith('.md')) relative = relative.replace(/\./g, '/');
    if (!relative.toLowerCase().endsWith('.md')) relative += '.md';
    relative = normalizeRelative(relative);
    return ensureInside(this.viewsPath, path.join(this.viewsPath, relative), 'mail Markdown view');
  }

  _assertView() {
    if (!this.view || typeof this.view.render !== 'function' || typeof this.view.compileMarkdown !== 'function') {
      throw new TypeError('RawNode View with render() and compileMarkdown() is required by Mail Studio.');
    }
  }

  _registerNamespace() {
    try { this.view?.namespace?.(this.namespace, this.viewsPath); } catch (error) { this.logger?.warn?.('[MailViewRenderer] namespace registration failed', error); }
  }

  async _dispatch(name, payload) {
    try { await Promise.resolve(this.events?.dispatch?.(name, payload)); } catch (error) { this.logger?.debug?.(`[MailViewRenderer] event ${name} failed`, error); }
  }
}

async function resolveMailableContext(input, options = {}) {
  if (!input) throw new TypeError('A mailable instance is required.');
  if (typeof input.resolveContext === 'function') return await input.resolveContext(options);
  const instance = typeof input === 'function' ? new input(options.data || {}, options) : input;
  const call = async (name, fallback) => typeof instance?.[name] === 'function' ? await instance[name](options) : fallback;
  const envelope = await call('envelope', {});
  const content = await call('content', {});
  const attachments = await call('attachments', []);
  const metadata = await call('metadata', {});
  const tags = await call('tags', []);
  const variables = await call('variables', {});
  const category = await call('category', instance?.constructor?.category || 'transactional');
  const name = await call('name', instance?.constructor?.mailName || instance?.constructor?.name || null);
  const id = await call('id', instance?.constructor?.id || null);
  return {
    mailable: instance,
    name,
    id,
    category,
    envelope,
    content,
    contract: variables,
    data: deepMerge({}, instance?.data || {}, content?.data || {}, options.data || {}),
    attachments,
    metadata,
    tags,
    locale: await call('locale', options.locale || null),
    theme: await call('theme', options.theme || null),
    tenant: await call('tenant', options.tenant || null),
    expiresAt: await call('expiresAt', null),
    idempotencyKey: await call('idempotencyKey', null),
    retryPolicy: await call('retryPolicy', {}),
    tracking: await call('tracking', {}),
    retention: await call('retention', {}),
  };
}

function normalizeViewReference(reference, namespace) {
  const value = isPlainObject(reference) ? (reference.view || reference.name || reference.template) : reference;
  const text = String(value || '').trim();
  if (!text) throw new TypeError('Mail view reference is empty.');
  if (path.isAbsolute(text)) return text;
  if (text.includes('::')) return text;
  const normalized = text.replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized.includes('..')) throw new TypeError(`Unsafe mail view reference: ${text}`);
  return `${namespace}::${normalized.replace(/\//g, '.')}`;
}

function looksLikeMarkdownSource(value) { return /\n/.test(value) || /^\s*(?:---\n|#{1,6}\s|[-*+]\s|>\s|```)/.test(value); }
function normalizeScalar(value) { return String(value || '').replace(/\s+/g, ' ').trim(); }
function normalizeText(value) { return String(value || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); }
function escapeHtml(value) { return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function hiddenPreheader(value) { return `<div data-rawnode-mail-preheader style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all">${escapeHtml(value)}</div>`; }
function wrapEmailDocument(body, options = {}) {
  const locale = escapeHtml(options.locale || 'en');
  return `<!doctype html>\n<html lang="${locale}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<meta name="x-apple-disable-message-reformatting">\n<title>${escapeHtml(options.subject || '')}</title>\n</head>\n<body style="margin:0;padding:0;background:#f5f5f5">${hiddenPreheader(options.preheader || '')}<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#f5f5f5"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff"><tr><td style="padding:32px;font-family:Arial,Helvetica,sans-serif;line-height:1.6;color:#1f2937">${body}</td></tr></table></td></tr></table></body>\n</html>`;
}
function withDeadline(promise, timeoutMs, label) {
  if (!timeoutMs) return Promise.resolve(promise);
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(`${label} timed out after ${timeoutMs}ms.`), { code: 'MAIL_RENDER_TIMEOUT' })), timeoutMs); }),
  ]);
}
function eventPayload(mailable, options) { return { mailable: mailable?.constructor?.name || (typeof mailable === 'string' ? mailable : null), tenantId: options.tenant || null, correlationId: options.correlationId || null, timestamp: new Date().toISOString() }; }

module.exports = MailViewRenderer;
module.exports.MailViewRenderer = MailViewRenderer;
module.exports.resolveMailableContext = resolveMailableContext;
