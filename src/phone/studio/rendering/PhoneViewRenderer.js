'use strict';

import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import PhoneEnvelope from '../contracts/PhoneEnvelope.js';
import PhoneContent from '../contracts/PhoneContent.js';
import PhoneVariableContract from '../contracts/PhoneVariableContract.js';
import PhoneMessagePolicy from '../contracts/PhoneMessagePolicy.js';
import PhoneVariableValidator from '../validation/PhoneVariableValidator.js';
import PhonePolicyValidator from '../validation/PhonePolicyValidator.js';
import PhoneLinkValidator from '../validation/PhoneLinkValidator.js';
import PhoneMarkdownTextRenderer from './PhoneMarkdownTextRenderer.js';
import PhoneTextNormalizer from './PhoneTextNormalizer.js';
import PhoneSegmentAnalyzer from './PhoneSegmentAnalyzer.js';
import PhoneRenderResult from './PhoneRenderResult.js';
import {
  clone,
  deepMerge,
  ensureInside,
  exists,
  isPlainObject,
  kebab,
  normalizeRelative,
  sha256,
} from '../support/index.js';

export class PhoneViewRenderer {
  constructor(options = {}) {
    this.app = options.app || null;
    this.view = options.view || null;
    this.events = options.events || null;
    this.logger = options.logger || null;
    this.root = path.resolve(options.root || process.cwd());
    this.viewsPath = path.resolve(this.root, options.viewsPath || 'resources/views/phone');
    this.cachePath = path.resolve(this.root, options.cachePath || 'storage/framework/phone/cache');
    this.namespace = options.namespace || 'phone';
    this.strict = options.strict !== false;
    this.maxRenderMs = Number.isSafeInteger(options.maxRenderMs) ? options.maxRenderMs : 10_000;
    this.variableValidator = options.variableValidator || new PhoneVariableValidator(options.variables || {});
    this.policyValidator = options.policyValidator || new PhonePolicyValidator(options.policy || {});
    this.linkValidator = options.linkValidator || new PhoneLinkValidator(options.links || {});
    this.markdownRenderer = options.markdownRenderer || new PhoneMarkdownTextRenderer(options.markdown || {});
    this.normalizer = options.normalizer || new PhoneTextNormalizer(options.text || {});
    this.segmentAnalyzer = options.segmentAnalyzer || new PhoneSegmentAnalyzer({
      encodingDetector: options.encodingDetector,
      segmentCounter: options.segmentCounter,
    });
    this._registerNamespace();
  }

  setView(view) { this.view = view; this._registerNamespace(); return this; }
  setEvents(events) { this.events = events; return this; }

  async render(definition, options = {}) {
    const started = performance.now();
    await this._dispatch('phone:rendering', eventPayload(definition, options));
    const context = await resolveDefinitionContext(definition, options);
    const definitionValidation = options.definitionValidator
      ? await options.definitionValidator.validate(context, { throw: options.throw !== false })
      : { ok: true, errors: [], warnings: [] };
    const data = deepMerge({}, context.data, options.data || {});
    const contract = PhoneVariableContract.create(context.contract || {});
    const variables = await this.variableValidator.validate(data, contract, {
      throw: options.throwVariables !== false,
      unknown: options.unknownVariables,
      maxBytes: options.maxVariableBytes,
    });
    const content = PhoneContent.create(context.content || {});
    const envelope = PhoneEnvelope.create({ channel: context.channel, ...(context.envelope || {}) });
    const policy = PhoneMessagePolicy.create({
      category: context.category,
      ...(context.policy?.toJSON?.() || context.policy || {}),
      ...(content.maxSegments != null ? { maxSegments: content.maxSegments } : {}),
    });
    let text = content.text || '';
    let caption = content.mmsCaption || null;
    let markdownResult = null;

    if (content.markdown) {
      markdownResult = await this._renderMarkdown(content.markdown, variables.data, {
        ...content.markdownOptions,
        locale: context.locale,
        theme: context.theme,
        tenant: context.tenant,
      });
      if (!text) text = this.markdownRenderer.render(markdownResult.markdown || markdownResult.source || '', options.markdown || {});
    }
    if (content.view) text = await this._renderView(content.view, variables.data, content.renderOptions);
    if (content.mmsCaptionView) caption = await this._renderView(content.mmsCaptionView, variables.data, content.renderOptions);
    if (content.layout && text) text = await this._renderLayout(content.layout, text, variables.data, content.renderOptions);

    text = decodeTextEntities(text);
    if (caption != null) caption = decodeTextEntities(caption);

    text = this.normalizer.normalize(text, {
      maxBytes: content.maxBodyBytes || options.maxBodyBytes,
      unicodeForm: options.unicodeForm,
    });
    if (caption != null) caption = this.normalizer.normalize(caption, { maxBytes: options.maxCaptionBytes || 16 * 1024 });

    const analysis = this.segmentAnalyzer.analyze(text, options.segments || {});
    const linkValidation = this.linkValidator.validate(text, {
      requireHttps: policy.requireHttps,
      ...options.links,
    });
    const draft = {
      definition: context.name || definition?.constructor?.name || null,
      id: context.id || kebab(String(context.name || '').replace(/Message$/, '')),
      category: context.category || 'transactional',
      channel: context.channel || envelope.channel || 'sms',
      envelope,
      text,
      caption,
      analysis,
      links: linkValidation.links,
      data: variables.data,
      redactedData: variables.redactedData,
      metadata: clone(context.metadata || {}),
      tags: [...(context.tags || [])],
      locale: context.locale || null,
      theme: context.theme || null,
      tenant: context.tenant || null,
      expiresAt: normalizeDate(context.expiresAt),
      idempotencyKey: context.idempotencyKey || null,
      policy,
      variableValidation: variables,
    };
    const policyResult = await this.policyValidator.validate(draft, policy, {
      throw: options.throwPolicy !== false,
      phoneManager: options.phoneManager || null,
      consent: options.consent ?? context.consent ?? null,
      tenant: context.tenant || null,
    });
    const result = new PhoneRenderResult({
      ...draft,
      policyResult,
      durationMs: performance.now() - started,
      hash: sha256(text),
      diagnostics: {
        definitionValidation,
        linkValidation,
        markdown: markdownResult ? { meta: markdownResult.meta || {}, title: markdownResult.title || null } : null,
      },
    });
    await this._dispatch('phone:rendered', {
      ...eventPayload(definition, options),
      definition: result.definition,
      category: result.category,
      channel: result.channel,
      durationMs: result.durationMs,
      bytes: Buffer.byteLength(result.text),
      encoding: result.analysis.encoding,
      segments: result.analysis.segments,
      hash: result.hash,
    });
    return result;
  }

  async _renderView(reference, data, options = {}) {
    this._assertView(false);
    const normalized = normalizeViewReference(reference, this.namespace);
    return await withDeadline(this.view.render(normalized, data, {
      ...(isPlainObject(options) ? options : {}),
      target: 'ssr',
      hydrate: false,
    }), this.maxRenderMs, `Rendering phone view [${normalized}]`);
  }

  async _renderLayout(reference, content, data, options = {}) {
    // RawView correctly escapes interpolation values. For a text-only layout,
    // however, the already-rendered message body must be inserted verbatim so
    // characters such as '&' do not become '&amp;' on the SMS wire. A unique
    // placeholder preserves normal escaping for every other variable.
    const placeholder = `__RN_PHONE_CONTENT_${sha256(`${content}:${Date.now()}`).slice(0, 20)}__`;
    const rendered = await this._renderView(reference, {
      ...data,
      content: placeholder,
      phone_content: placeholder,
    }, options);
    return String(rendered).split(placeholder).join(String(content));
  }

  async _renderMarkdown(reference, data, options = {}) {
    this._assertView(true);
    const resolved = await this._resolveMarkdownReference(reference);
    return await withDeadline(this.view.compileMarkdown(resolved, data, {
      ...options,
      components: options.components !== false,
      componentRenderOpts: { target: 'ssr', hydrate: false, ...(options.componentRenderOpts || {}) },
    }), this.maxRenderMs, `Rendering phone Markdown [${resolved}]`);
  }

  async _resolveMarkdownReference(reference) {
    const value = isPlainObject(reference) ? (reference.view || reference.name || reference.source || '') : reference;
    const text = String(value || '');
    if (!text.trim()) throw new TypeError('Phone Markdown content requires a view name or source.');
    if (looksLikeMarkdownSource(text) || (isPlainObject(reference) && reference.source != null)) {
      const source = isPlainObject(reference) && reference.source != null ? String(reference.source) : text;
      await mkdir(path.join(this.cachePath, 'inline'), { recursive: true });
      const file = ensureInside(this.cachePath, path.join(this.cachePath, 'inline', `${sha256(source)}.md`), 'inline phone Markdown');
      if (!await exists(file)) await writeFile(file, source, 'utf8');
      return file;
    }
    let relative = text.replace(new RegExp(`^${escapeRegExp(this.namespace)}::`), '').replace(/\\/g, '/');
    if (!relative.includes('/') && !relative.toLowerCase().endsWith('.md')) relative = relative.replace(/\./g, '/');
    if (!relative.toLowerCase().endsWith('.md')) relative += '.md';
    relative = normalizeRelative(relative);
    return ensureInside(this.viewsPath, path.join(this.viewsPath, relative), 'phone Markdown view');
  }

  _assertView(markdown) {
    if (!this.view || typeof this.view.render !== 'function' || (markdown && typeof this.view.compileMarkdown !== 'function')) {
      throw new TypeError(`RawNode View with render()${markdown ? ' and compileMarkdown()' : ''} is required by Phone Studio.`);
    }
  }
  _registerNamespace() { try { this.view?.namespace?.(this.namespace, this.viewsPath); } catch (error) { this.logger?.warn?.('[PhoneViewRenderer] namespace registration failed', error); } }
  async _dispatch(name, payload) { try { await Promise.resolve(this.events?.dispatch?.(name, payload)); } catch (error) { this.logger?.debug?.(`[PhoneViewRenderer] event ${name} failed`, error); } }
}

async function resolveDefinitionContext(input, options = {}) {
  if (!input) throw new TypeError('A phone message definition is required.');
  const instance = typeof input === 'function' ? new input(options.data || {}, options) : input;
  if (typeof instance.resolveContext === 'function') return await instance.resolveContext(options);
  const call = async (name, fallback) => typeof instance?.[name] === 'function' ? await instance[name](options) : fallback;
  const envelope = await call('envelope', {});
  const content = await call('content', {});
  const variables = await call('variables', {});
  const policy = await call('policy', {});
  const metadata = await call('metadata', {});
  const tags = await call('tags', []);
  const category = await call('category', instance?.constructor?.category || 'transactional');
  const channel = await call('channel', envelope?.channel || instance?.constructor?.channel || 'sms');
  const name = await call('name', instance?.constructor?.messageName || instance?.constructor?.name || null);
  const id = await call('id', instance?.constructor?.id || null);
  return {
    definition: instance,
    name,
    id,
    category,
    channel,
    envelope,
    content,
    contract: variables,
    policy,
    data: deepMerge({}, instance?.data || {}, content?.data || {}, options.data || {}),
    metadata,
    tags,
    locale: await call('locale', options.locale || null),
    theme: await call('theme', options.theme || null),
    tenant: await call('tenant', options.tenant || null),
    expiresAt: await call('expiresAt', null),
    idempotencyKey: await call('idempotencyKey', null),
    consent: options.consent ?? instance?.context?.consent ?? instance?.data?.consent ?? null,
  };
}
function normalizeViewReference(reference, namespace) { const text = String(reference || '').trim(); if (!text) throw new TypeError('Phone view reference is required.'); if (text.includes('::')) return text; const normalized = text.replace(/\\/g, '/').replace(/^\/+/, ''); if (normalized.includes('..')) throw new TypeError(`Unsafe phone view reference: ${text}`); return `${namespace}::${normalized.replace(/\//g, '.')}`; }
function looksLikeMarkdownSource(value) { return /\n/.test(value) || /^\s*(?:---\n|#{1,6}\s|[-*+]\s|>\s|```)/.test(value); }
function decodeTextEntities(value) {
  return String(value ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}
function normalizeDate(value) { if (!value) return null; const date = value instanceof Date ? value : new Date(value); return Number.isNaN(date.getTime()) ? null : date.toISOString(); }
function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function eventPayload(definition, options) { return { definition: definition?.constructor?.messageName || definition?.constructor?.name || null, story: options.story || null, tenant: options.tenant || null, locale: options.locale || null }; }
function withDeadline(promise, timeoutMs, label) { if (!(timeoutMs > 0)) return Promise.resolve(promise); let timer; return Promise.race([Promise.resolve(promise), new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(`${label} timed out after ${timeoutMs}ms.`), { code: 'PHONE_RENDER_TIMEOUT' })), timeoutMs); timer.unref?.(); })]).finally(() => clearTimeout(timer)); }

export default PhoneViewRenderer;
