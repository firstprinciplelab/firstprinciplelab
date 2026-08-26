'use strict';

import { cloneJson } from '../security/payload.js';
import { LIVE_MARKDOWN_TRUST } from './LiveViewDescriptor.js';
import { LiveViewError } from './LiveViewError.js';

const COMPONENT_NAME_RE = /^[A-Za-z][A-Za-z0-9_.:/-]{0,255}$/;
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,159}$/;
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export class LiveViewRenderContext {
  constructor(options = {}) {
    this.component = options.component || null;
    this.descriptor = options.descriptor || null;
    this.renderer = options.renderer || null;
    this.registry = options.registry || null;
    this.app = options.app || this.component?.app || null;
    this.view = options.view || this.component?.view || null;
    this.runtime = options.runtime || this.component?.live || null;
    this.logger = options.logger || this.component?.logger || console;
    this.metrics = options.metrics || this.runtime?.metrics || null;
    this.production = options.production === true;
    this.config = options.config && typeof options.config === 'object' ? options.config : Object.create(null);
    this.renderOptions = options.renderOptions && typeof options.renderOptions === 'object' ? options.renderOptions : Object.create(null);
    this.startedAt = Date.now();
    this.embeddedLiveCount = 0;
  }

  rnvData() {
    const publicProps = this.component?.publicProps && typeof this.component.publicProps === 'object'
      ? this.component.publicProps
      : Object.create(null);
    const state = this.component?.state && typeof this.component.state === 'object'
      ? this.component.state
      : Object.create(null);
    return {
      // This is intentionally the exact pre-Markdown Live RNV contract.
      ...publicProps,
      ...state,
      $props: publicProps,
      $state: state,
      $component: this.component,
      $errors: this.component?.errors?.() || Object.create(null),
    };
  }

  markdownData() {
    const publicProps = this._publicProps();
    const state = this._state();
    const errors = cloneJson(this.component?.errors?.() || Object.create(null));
    return {
      ...publicProps,
      ...state,
      $props: publicProps,
      $state: state,
      $errors: errors,
      $live: this.publicLiveContext(),
      liveMarkdownChild: async (name, props = {}, options = {}) => await this.renderEmbeddedLive(name, props, options),
    };
  }

  docsData() {
    return this.markdownData();
  }

  publicLiveContext() {
    const component = this.component;
    return Object.freeze({
      name: component?.name || component?.constructor?.key || null,
      cid: component?.cid || null,
      treeId: component?.treeId || null,
      rootId: component?.rootId || null,
      parentId: component?.parentId || null,
      key: component?.componentKey || component?.constructor?.key || null,
      revision: Number(component?.componentRevision || 0),
      propsRevision: component?.publicPropsRevision || component?.propsRevision || null,
      format: this.descriptor?.format || null,
      view: this.descriptor?.name || null,
    });
  }

  markdownOptions(overrides = {}) {
    const descriptor = this.descriptor;
    const options = descriptor?.options || Object.create(null);
    const trust = descriptor?.trust || LIVE_MARKDOWN_TRUST.APPLICATION;
    const integration = this.config?.markdown && typeof this.config.markdown === 'object'
      ? this.config.markdown
      : Object.create(null);
    const componentsAllowed = trust === LIVE_MARKDOWN_TRUST.APPLICATION
      && integration.enabled !== false
      && options.components !== false;
    const tokensAllowed = trust === LIVE_MARKDOWN_TRUST.UNTRUSTED
      ? options.tokens === true && integration.allowUntrustedTokens === true
      : options.tokens !== false;

    return {
      ...(options.markdown && typeof options.markdown === 'object' ? options.markdown : {}),
      ...(Object.prototype.hasOwnProperty.call(options, 'toc') ? { toc: options.toc !== false } : {}),
      ...(options.tocDepth != null ? { tocDepth: options.tocDepth } : {}),
      ...(options.title != null ? { title: String(options.title) } : {}),
      tokens: tokensAllowed ? (options.tokenOptions || true) : false,
      components: componentsAllowed
        ? (options.componentOptions && typeof options.componentOptions === 'object' ? options.componentOptions : {})
        : false,
      ...overrides,
    };
  }

  async renderEmbeddedLive(name, props = {}, options = {}) {
    const descriptor = this.descriptor;
    const trust = descriptor?.trust || LIVE_MARKDOWN_TRUST.APPLICATION;
    const markdownConfig = this.config?.markdown && typeof this.config.markdown === 'object'
      ? this.config.markdown
      : Object.create(null);
    const embedded = markdownConfig.liveComponents && typeof markdownConfig.liveComponents === 'object'
      ? markdownConfig.liveComponents
      : Object.create(null);

    if (trust !== LIVE_MARKDOWN_TRUST.APPLICATION || descriptor?.options?.components === false || embedded.enabled === false) {
      throw new LiveViewError('Embedded Live components are disabled for this Markdown trust profile.', {
        code: 'LIVE_MARKDOWN_COMPONENTS_DISABLED',
        status: 403,
        details: { trust },
      });
    }

    const componentName = String(name ?? '').trim();
    if (!COMPONENT_NAME_RE.test(componentName) || componentName.includes('..')) {
      throw new LiveViewError('Embedded Live component name is invalid.', {
        code: 'LIVE_MARKDOWN_BRIDGE_INVALID',
        status: 422,
      });
    }

    if (!isAllowedComponent(componentName, embedded.allow, embedded.deny, this.production)) {
      throw new LiveViewError(`Embedded Live component is not allowlisted: ${componentName}.`, {
        code: 'LIVE_MARKDOWN_LIVE_COMPONENT_DENIED',
        status: 403,
        details: { component: componentName },
      });
    }

    const key = String(options?.key ?? props?.key ?? '').trim();
    const requireKey = embedded.requireStableKey !== false;
    if (requireKey && !KEY_RE.test(key)) {
      throw new LiveViewError('Embedded Live components require a stable key.', {
        code: 'LIVE_MARKDOWN_LIVE_COMPONENT_KEY_REQUIRED',
        status: 422,
        details: { component: componentName },
      });
    }

    const maxComponents = boundedInteger(embedded.maxPerRender, 64, 0, 1024);
    if (++this.embeddedLiveCount > maxComponents) {
      throw new LiveViewError('Markdown embedded Live component limit exceeded.', {
        code: 'LIVE_MARKDOWN_LIVE_COMPONENT_LIMIT',
        status: 413,
        details: { maxComponents },
      });
    }

    const maxDepth = boundedInteger(embedded.maxDepth, 16, 1, 128);
    if (Number(this.component?.treeDepth || 0) + 1 > maxDepth) {
      throw new LiveViewError('Markdown embedded Live component nesting limit exceeded.', {
        code: 'LIVE_MARKDOWN_LIVE_COMPONENT_DEPTH',
        status: 413,
        details: { maxDepth },
      });
    }

    if (!this.component || typeof this.component.child !== 'function') {
      throw new LiveViewError('Markdown embedded Live rendering requires an active parent Live component.', {
        code: 'LIVE_MARKDOWN_BRIDGE_INVALID',
        status: 409,
      });
    }

    const childProps = sanitizeBridgeProps(props, embedded.maxPropBytes);
    delete childProps.key;
    if (options?.slot != null && embedded.exposeSlot === true) childProps.slot = String(options.slot);

    this.metrics?.inc?.('live_view_embedded_components_total', 1, { format: 'markdown' });
    return await this.component.child(componentName, childProps, {
      key: key || undefined,
      refresh: options?.refresh === true,
    });
  }

  result(html, metadata = {}) {
    return Object.freeze({
      html: String(html ?? ''),
      format: this.descriptor?.format || 'rnv',
      view: this.descriptor?.name || null,
      trust: this.descriptor?.trust || LIVE_MARKDOWN_TRUST.APPLICATION,
      descriptor: this.descriptor,
      title: metadata.title ?? null,
      meta: metadata.meta && typeof metadata.meta === 'object' ? cloneJson(metadata.meta) : Object.create(null),
      toc: Array.isArray(metadata.toc) ? cloneJson(metadata.toc) : [],
      layout: metadata.layout ?? this.descriptor?.options?.layout ?? null,
      pageModules: Array.isArray(this.descriptor?.options?.pageModules)
        ? Array.from(this.descriptor.options.pageModules)
        : [],
      sdspaRegions: Array.isArray(this.descriptor?.options?.sdspaRegions)
        ? Array.from(this.descriptor.options.sdspaRegions)
        : [],
      morph: this.descriptor?.options?.morph == null
        ? null
        : this.descriptor.options.morph !== false,
      filePath: metadata.filePath ? String(metadata.filePath) : null,
      sourceBytes: Number(metadata.sourceBytes || 0),
      htmlBytes: Buffer.byteLength(String(html ?? '')),
      renderedAt: Date.now(),
    });
  }

  _publicProps() {
    return cloneJson(this.component?.publicProps && typeof this.component.publicProps === 'object'
      ? this.component.publicProps
      : Object.create(null));
  }

  _state() {
    return cloneJson(this.component?.state && typeof this.component.state === 'object'
      ? this.component.state
      : Object.create(null));
  }
}

function sanitizeBridgeProps(value, configuredMaxBytes) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : Object.create(null);
  const maxBytes = boundedInteger(configuredMaxBytes, 64 * 1024, 256, 1024 * 1024);
  const output = {};
  for (const [key, entry] of Object.entries(source)) {
    if (UNSAFE_KEYS.has(key)) continue;
    output[key] = cloneJson(entry);
  }
  const bytes = Buffer.byteLength(JSON.stringify(output));
  if (bytes > maxBytes) {
    throw new LiveViewError('Embedded Live component props exceed the configured byte limit.', {
      code: 'LIVE_MARKDOWN_LIVE_COMPONENT_LIMIT',
      status: 413,
      details: { maxBytes },
    });
  }
  return output;
}

function isAllowedComponent(name, allow, deny, production = false) {
  const denied = normalizePatterns(deny);
  if (denied.some((pattern) => matchPattern(name, pattern))) return false;
  const allowed = normalizePatterns(allow);
  if (!allowed.length) return production !== true;
  return allowed.some((pattern) => matchPattern(name, pattern));
}

function normalizePatterns(value) {
  if (value == null || value === '') return [];
  return (Array.isArray(value) ? value : String(value).split(','))
    .map((entry) => String(entry).trim())
    .filter(Boolean)
    .slice(0, 512);
}

function matchPattern(value, pattern) {
  if (pattern === '*') return true;
  if (!pattern.includes('*')) return value === pattern;
  const expression = `^${pattern.split('*').map(escapeRegExp).join('.*')}$`;
  return new RegExp(expression).test(value);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function boundedInteger(value, fallback, min, max) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback;
}

export default LiveViewRenderContext;
