// resources/assets/js/rawnode-sdspa.js
// RawNode Enterprise SDSPA Navigation Runtime v3
// Zero dependencies. Deterministic assets + explicit page mount/unmount.
'use strict';

(() => {
  const G = typeof globalThis !== 'undefined' ? globalThis : window;
  const D = G.document;
  if (!D) return;

  const RawNode = G.RawNode = G.RawNode || {};
  const RUNTIME_VERSION = 3;
  const RUNTIME_KEY = '__rawnodeSdspaRuntime';
  const REGISTRY_KEY = '__rawnodeSdspaPageModules';
  const HEAD_TEMPLATE_IDS = ['__RAWPRESS_SPA_HEAD__', '__RAWNODE_SDSPA_HEAD__'];
  const MANIFEST_ID = '__RAWNODE_SDSPA_MANIFEST__';
  const HEAD_MANAGED_ATTR = 'data-rn-sdspa-managed-head';
  const EXECUTABLE_SCRIPT_TYPES = new Set([
    '',
    'text/javascript',
    'application/javascript',
    'module',
  ]);

  // copySafeAttributes() preserves these browser security/loading contracts
  // (and every other non-event attribute) when assets are recreated.
  const PRESERVED_ASSET_ATTRIBUTES = Object.freeze([
    'nonce',
    'integrity',
    'crossorigin',
    'referrerpolicy',
    'fetchpriority',
    'defer',
    'async',
    'nomodule',
    'media',
  ]);

  const REQUEST_HEADERS = Object.freeze({
    'X-RawNode-SDSPA': '1',
    'X-RawNode-SPA': '1',
    'X-RawPress-SPA': '1',
    'X-Requested-With': 'RawNodeSDSPA',
    Accept: 'text/html, application/xhtml+xml',
  });

  const DEFAULTS = Object.freeze({
    enabled: true,
    target: '#app',
    layoutTarget: '#rn-layout',
    morph: false,
    preserveScroll: true,
    titleStrategy: 'server',
    fallbackReload: true,
    debug: false,
    trace: {
      enabled: false,
      console: false,
      historyLimit: 50,
    },
    head: {
      enabled: true,
      allowInlineScripts: false,
      allowInlineStyles: true,
      nonce: null,
    },
    navigation: {
      sameOrigin: true,
      interceptLinks: true,
      interceptForms: true,
      interceptUnsafeForms: false,
      timeoutMs: 30000,
      allowedPrefixes: ['/'],
      deny: [],
      layoutMismatchStrategy: 'reload',
      buildMismatchStrategy: 'reload',
    },
    history: {
      enabled: true,
      restoreOnPop: true,
    },
    scroll: {
      restore: true,
      topOnNavigate: true,
      focusTarget: true,
    },
    fetch: {
      credentials: 'same-origin',
      redirect: 'follow',
      cache: 'no-store',
    },
    assets: {
      enabled: true,
      waitForStyles: true,
      waitForCriticalImages: true,
      styleTimeoutMs: 10000,
      scriptTimeoutMs: 15000,
      imageTimeoutMs: 10000,
      failFast: true,
      allowInlineScripts: false,
      persistentAttr: 'data-rn-core',
      scopeAttr: 'data-rn-asset-scope',
      pageStyleAttr: 'data-rn-page-style',
      pageScriptAttr: 'data-rn-page-script',
      pageModuleAttr: 'data-rn-page-module',
      layoutStyleAttr: 'data-rn-layout-style',
      layoutScriptAttr: 'data-rn-layout-script',
      ignoreAttr: 'data-rn-ignore-spa',
      reloadAttr: 'data-rn-reload',
      criticalImageAttr: 'data-rn-critical',
      criticalBackgroundAttr: 'data-rn-critical-background',
    },
    lifecycle: {
      modulesRequired: false,
      mountTimeoutMs: 15000,
      unmountTimeoutMs: 5000,
      legacyEvents: [
        'rawnode:page:load',
        'rawnode:sdspa:page:load',
      ],
    },
    client: {
      autoStart: true,
    },
  });

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function deepMerge(target, ...sources) {
    const output = { ...(target || {}) };
    for (const source of sources) {
      if (!isPlainObject(source)) continue;
      for (const [key, value] of Object.entries(source)) {
        output[key] = isPlainObject(value) && isPlainObject(output[key])
          ? deepMerge(output[key], value)
          : value;
      }
    }
    return output;
  }

  function asArray(value) {
    if (value === undefined || value === null || value === false || value === '') {
      return [];
    }
    const values = Array.isArray(value) ? value : String(value).split(',');
    return Array.from(new Set(
      values.map((entry) => String(entry || '').trim()).filter(Boolean),
    ));
  }

  function bool(value, fallback = false) {
    if (value === true || value === false) return value;
    if (value === undefined || value === null || value === '') return fallback;
    const text = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on', 'enabled'].includes(text)) return true;
    if (['0', 'false', 'no', 'off', 'disabled'].includes(text)) return false;
    return fallback;
  }

  function now() {
    try { return performance.now(); } catch { return Date.now(); }
  }

  function abortError(message = 'Operation aborted.') {
    try { return new DOMException(message, 'AbortError'); }
    catch {
      const error = new Error(message);
      error.name = 'AbortError';
      return error;
    }
  }

  async function awaitWithTimeout(value, timeoutMs, label, signal = null) {
    if (signal?.aborted) throw signal.reason || abortError(`${label} aborted.`);

    const promise = Promise.resolve(value);
    const limit = Number(timeoutMs || 0);
    if (!(limit > 0) && !signal) return promise;

    let timer = null;
    let abortHandler = null;
    const racers = [promise];

    if (limit > 0) {
      racers.push(new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`${label} timed out after ${limit}ms.`);
          error.code = 'SDSPA_LIFECYCLE_TIMEOUT';
          reject(error);
        }, limit);
      }));
    }

    if (signal) {
      racers.push(new Promise((_, reject) => {
        abortHandler = () => reject(signal.reason || abortError(`${label} aborted.`));
        signal.addEventListener('abort', abortHandler, { once: true });
      }));
    }

    try {
      return await Promise.race(racers);
    } finally {
      if (timer) clearTimeout(timer);
      if (abortHandler) signal?.removeEventListener?.('abort', abortHandler);
    }
  }

  function uid(prefix = 'rn-nav') {
    try {
      if (typeof crypto?.randomUUID === 'function') return `${prefix}-${crypto.randomUUID()}`;
    } catch {}
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  function normalizeUrl(value, base = G.location.href) {
    try { return new URL(value, base); } catch { return null; }
  }

  function absoluteUrl(value, base) {
    const url = normalizeUrl(value, base);
    if (!url) return String(value || '');
    url.hash = '';
    return url.href;
  }

  function sameOrigin(url) {
    return !!url && url.origin === G.location.origin;
  }

  function parseJson(value, fallback = null) {
    if (value === undefined || value === null || value === '') return fallback;
    try { return JSON.parse(String(value)); } catch { return fallback; }
  }

  function event(name, detail = {}, cancelable = false) {
    const fullName = `rawnode:sdspa:${name}`;
    const instance = new CustomEvent(fullName, { detail, cancelable });
    D.dispatchEvent(instance);
    return instance;
  }

  function nodeFromSelector(root, selector) {
    if (!root || !selector) return null;
    try { return root.querySelector(selector); } catch { return null; }
  }

  function readRuntimeConfig(root = D) {
    const element = root?.getElementById?.('rn-runtime-config')
      || root?.querySelector?.('#rn-runtime-config');
    if (!element) return null;
    return parseJson(element.textContent, null);
  }

  function pathAllowed(url, config) {
    if (!url) return false;
    const path = url.pathname || '/';
    const deny = Array.isArray(config.navigation?.deny)
      ? config.navigation.deny
      : [];
    if (deny.some((entry) => entry && path.startsWith(String(entry)))) return false;

    const allowed = Array.isArray(config.navigation?.allowedPrefixes)
      && config.navigation.allowedPrefixes.length
      ? config.navigation.allowedPrefixes
      : ['/'];
    return allowed.some((prefix) => path.startsWith(String(prefix || '/')));
  }

  function findAnchor(target) {
    return target?.closest?.('a[href]') || null;
  }

  function shouldIgnoreLink(anchor, nativeEvent, config) {
    if (!anchor?.href) return true;
    if (
      nativeEvent?.defaultPrevented
      || nativeEvent?.metaKey
      || nativeEvent?.ctrlKey
      || nativeEvent?.shiftKey
      || nativeEvent?.altKey
      || (nativeEvent && nativeEvent.button !== 0)
    ) return true;
    if (anchor.target && anchor.target !== '_self') return true;
    if (anchor.hasAttribute('download')) return true;
    if (
      anchor.hasAttribute('data-no-sdspa')
      || anchor.hasAttribute('data-rn-no-sdspa')
      || anchor.getAttribute('rel') === 'external'
    ) return true;

    const url = normalizeUrl(anchor.href);
    if (!url || !['http:', 'https:'].includes(url.protocol)) return true;
    if (config.navigation.sameOrigin !== false && !sameOrigin(url)) return true;
    return !pathAllowed(url, config);
  }

  function formOptedOut(form) {
    return !!form && (
      form.hasAttribute('data-no-sdspa')
      || form.hasAttribute('data-rn-no-sdspa')
    );
  }

  function formOptedIn(form) {
    return !!form && (
      form.hasAttribute('data-sdspa')
      || form.hasAttribute('data-rn-sdspa')
    );
  }

  function serializeForm(form) {
    const method = String(form?.method || 'GET').toUpperCase();
    const url = normalizeUrl(form?.action || G.location.href);
    if (!url) return null;
    const body = new FormData(form);

    if (method === 'GET' || method === 'HEAD') {
      for (const [key, value] of body.entries()) {
        url.searchParams.append(key, value);
      }
      return { method, url, body: null };
    }

    return { method, url, body };
  }

  function shouldIgnoreForm(form, nativeEvent, config) {
    if (!form || nativeEvent?.defaultPrevented || formOptedOut(form)) return true;
    const request = serializeForm(form);
    if (!request) return true;

    const safe = request.method === 'GET' || request.method === 'HEAD';
    const optedIn = formOptedIn(form);
    if (!safe && !optedIn && config.navigation.interceptUnsafeForms !== true) return true;
    if (!optedIn && form.querySelector('input[type="file"]')) return true;
    if (
      !optedIn
      && String(form.enctype || '').toLowerCase().includes('multipart')
    ) return true;
    if (config.navigation.sameOrigin !== false && !sameOrigin(request.url)) return true;
    return !pathAllowed(request.url, config);
  }

  class NavigationTrace {
    constructor(runtime, id, sourceUrl, destinationUrl, options = {}) {
      this.runtime = runtime;
      this.id = id;
      this.sourceUrl = sourceUrl;
      this.destinationUrl = destinationUrl;
      this.source = options.source || 'programmatic';
      this.startedAt = now();
      this.endedAt = null;
      this.status = 'started';
      this.responseStatus = null;
      this.responseContentType = null;
      this.responseMode = null;
      this.sourceLayout = null;
      this.destinationLayout = null;
      this.assets = {
        discovered: [],
        reused: [],
        loaded: [],
        skipped: [],
        failed: [],
        removed: [],
      };
      this.scriptsExecuted = [];
      this.scriptsFailed = [];
      this.initializersExecuted = [];
      this.initializersFailed = [];
      this.cleanupHooksExecuted = [];
      this.stages = [];
      this.currentStage = null;
      this._stageStarted = null;
      this.error = null;
    }

    stage(name, details = null) {
      const timestamp = now();
      if (this.currentStage) {
        this.stages.push({
          name: this.currentStage,
          durationMs: timestamp - this._stageStarted,
        });
      }
      this.currentStage = name;
      this._stageStarted = timestamp;
      if (details !== null) this.log(name, details);
    }

    log(name, details = null) {
      if (this.runtime.config.trace?.console || this.runtime.config.debug) {
        console.debug(`[RawNode SDSPA][${this.id}] ${name}`, details || '');
      }
    }

    finish(status, error = null) {
      const timestamp = now();
      if (this.currentStage) {
        this.stages.push({
          name: this.currentStage,
          durationMs: timestamp - this._stageStarted,
        });
      }
      this.currentStage = null;
      this.endedAt = timestamp;
      this.status = status;
      this.error = error
        ? {
            name: error.name,
            message: error.message,
            code: error.code || null,
            stack: error.stack || null,
          }
        : null;
      this.navigationDuration = timestamp - this.startedAt;
      this.runtime.rememberTrace(this);
      return this;
    }

    toJSON() {
      return {
        navigationId: this.id,
        sourceUrl: this.sourceUrl,
        destinationUrl: this.destinationUrl,
        source: this.source,
        status: this.status,
        responseStatus: this.responseStatus,
        responseContentType: this.responseContentType,
        responseMode: this.responseMode,
        sourceLayout: this.sourceLayout,
        destinationLayout: this.destinationLayout,
        assetsDiscovered: this.assets.discovered,
        assetsReused: this.assets.reused,
        assetsLoaded: this.assets.loaded,
        assetsSkipped: this.assets.skipped,
        assetsFailed: this.assets.failed,
        assetsRemoved: this.assets.removed,
        scriptsExecuted: this.scriptsExecuted,
        scriptsFailed: this.scriptsFailed,
        initializersExecuted: this.initializersExecuted,
        initializersFailed: this.initializersFailed,
        cleanupHooksExecuted: this.cleanupHooksExecuted,
        stages: this.stages,
        navigationDuration: this.navigationDuration,
        error: this.error,
      };
    }
  }

  function readManifest(doc) {
    const element = doc?.getElementById?.(MANIFEST_ID);
    if (!element) return null;
    const manifest = parseJson(element.textContent, null);
    element.remove();
    return manifest;
  }

  function extractHeadTemplate(doc) {
    for (const id of HEAD_TEMPLATE_IDS) {
      const element = doc?.getElementById?.(id);
      if (element) return element;
    }
    return doc?.querySelector?.('template[data-rn-sdspa-head]') || null;
  }

  function parsePayload(html, responseUrl) {
    const parser = new DOMParser();
    const source = String(html || '');
    const doc = parser.parseFromString(source, 'text/html');
    const manifest = readManifest(doc) || {};
    const template = extractHeadTemplate(doc);
    const headHtml = template?.innerHTML || '';
    template?.remove();

    const headDoc = parser.parseFromString(
      `<!doctype html><html><head>${headHtml}</head><body></body></html>`,
      'text/html',
    );

    const declaredBase = headDoc.querySelector('base[href]')?.getAttribute('href');
    const baseUrl = absoluteUrl(declaredBase || responseUrl, responseUrl);

    return {
      doc,
      headDoc,
      manifest,
      baseUrl,
      responseUrl,
      bodyHtml: doc.body?.innerHTML || source,
    };
  }

  function responseHeader(response, name, fallback = null) {
    const value = response?.headers?.get?.(name);
    return value === null || value === undefined || value === '' ? fallback : value;
  }

  function responseMeta(parsed, response, config) {
    const manifest = parsed.manifest || {};
    const regions = parseJson(
      responseHeader(response, 'X-RawNode-SDSPA-Regions', ''),
      manifest.regions || [],
    );
    const pageModules = parseJson(
      responseHeader(response, 'X-RawNode-SDSPA-Page-Modules', ''),
      manifest.pageModules || [],
    );

    return {
      target:
        responseHeader(response, 'X-RawNode-SDSPA-Target')
        || manifest.target
        || config.target,
      layoutTarget:
        responseHeader(response, 'X-RawNode-SDSPA-Layout-Target')
        || manifest.layoutTarget
        || config.layoutTarget,
      layout:
        responseHeader(response, 'X-RawNode-SDSPA-Layout')
        || manifest.layout
        || null,
      morph: bool(
        responseHeader(response, 'X-RawNode-SDSPA-Morph'),
        manifest.morph === true,
      ),
      preserveScroll: bool(
        responseHeader(response, 'X-RawNode-SDSPA-Preserve-Scroll'),
        manifest.preserveScroll !== false,
      ),
      title:
        responseHeader(response, 'X-RawNode-SDSPA-Title')
        || manifest.title
        || parsed.headDoc.querySelector('title')?.textContent
        || null,
      titleStrategy:
        responseHeader(response, 'X-RawNode-SDSPA-Title-Strategy')
        || manifest.titleStrategy
        || config.titleStrategy,
      regions: asArray(regions),
      pageModules: asArray(pageModules),
      build:
        responseHeader(response, 'X-RawNode-SDSPA-Build')
        || manifest.build
        || null,
      trace:
        responseHeader(response, 'X-RawNode-SDSPA-Trace')
        || manifest.trace
        || null,
      htmlAttributes: manifest.htmlAttributes || {},
      bodyAttributes: manifest.bodyAttributes || {},
    };
  }

  function copySafeAttributes(source, destination) {
    for (const attribute of Array.from(source?.attributes || [])) {
      if (!attribute?.name || /^on/i.test(attribute.name)) continue;
      destination.setAttribute(attribute.name, attribute.value);
    }
  }

  function syncAttributes(target, attributes, options = {}) {
    if (!target || !attributes || typeof attributes !== 'object') return;
    const preserve = new Set(options.preserve || []);
    const prefixes = options.prefixes || ['data-', 'aria-'];
    const exact = new Set(options.exact || ['class', 'lang', 'dir', 'role']);

    const incomingNames = new Set(Object.keys(attributes));
    for (const attribute of Array.from(target.attributes || [])) {
      const name = attribute.name;
      if (preserve.has(name)) continue;
      const managed = exact.has(name) || prefixes.some((prefix) => name.startsWith(prefix));
      if (managed && !incomingNames.has(name)) target.removeAttribute(name);
    }

    for (const [name, value] of Object.entries(attributes)) {
      if (/^on/i.test(name) || preserve.has(name)) continue;
      target.setAttribute(name, String(value));
    }
  }

  function currentLayoutKey(config) {
    return String(
      D.documentElement.dataset.rnLayoutKey
      || nodeFromSelector(D, config.layoutTarget)?.dataset.rnLayout
      || nodeFromSelector(D, '[data-rn-layout]')?.dataset.rnLayout
      || '',
    ).trim();
  }

  function currentBuild() {
    return String(
      D.documentElement.dataset.rnDocsShellBuild
      || nodeFromSelector(D, '#app')?.dataset.rnDocsShellBuild
      || '',
    ).trim();
  }

  function assetScope(node, config) {
    const settings = config.assets;
    const explicit = String(node?.getAttribute?.(settings.scopeAttr) || '').trim();
    if (['persistent', 'layout', 'page'].includes(explicit)) return explicit;
    if (node?.hasAttribute?.(settings.persistentAttr)) return 'persistent';
    if (
      node?.hasAttribute?.(settings.layoutStyleAttr)
      || node?.hasAttribute?.(settings.layoutScriptAttr)
    ) return 'layout';
    return 'page';
  }

  function isExecutableScript(node) {
    if (!node || node.tagName !== 'SCRIPT') return false;
    const type = String(node.getAttribute('type') || '').trim().toLowerCase();
    return EXECUTABLE_SCRIPT_TYPES.has(type);
  }

  function isStylesheet(node) {
    if (!node || node.tagName !== 'LINK') return false;
    const rel = String(node.getAttribute('rel') || '').toLowerCase().split(/\s+/);
    return rel.includes('stylesheet') && !!node.getAttribute('href');
  }

  function isPreload(node) {
    if (!node || node.tagName !== 'LINK') return false;
    const rel = String(node.getAttribute('rel') || '').toLowerCase().split(/\s+/);
    return rel.includes('preload') || rel.includes('modulepreload') || rel.includes('prefetch');
  }

  function isInlineStyle(node) {
    return !!node && node.tagName === 'STYLE';
  }

  function isInlineScript(node) {
    return isExecutableScript(node) && !node.getAttribute('src');
  }

  function isIgnoredAsset(node, config) {
    return !!node && (
      node.hasAttribute(config.assets.ignoreAttr)
      || node.hasAttribute('data-no-sdspa')
      || node.hasAttribute('data-rn-no-sdspa')
    );
  }

  function markExistingAssets(config) {
    const nodes = [
      ...D.head.querySelectorAll('link[href], style, script[src], script:not([src])'),
      ...D.body.querySelectorAll('script[src], script:not([src])'),
    ];

    for (const node of nodes) {
      if (isIgnoredAsset(node, config)) continue;
      const accepted = isStylesheet(node)
        || isPreload(node)
        || isInlineStyle(node)
        || isExecutableScript(node);
      if (!accepted) continue;
      if (!node.hasAttribute(config.assets.scopeAttr)) {
        node.setAttribute(config.assets.scopeAttr, assetScope(node, config));
      }
    }
  }

  function rewriteUrlAttribute(node, name, baseUrl) {
    const value = node.getAttribute(name);
    if (!value || value.startsWith('#') || /^data:|^blob:|^javascript:/i.test(value)) return;
    node.setAttribute(name, absoluteUrl(value, baseUrl));
  }

  function rewriteSrcset(value, baseUrl) {
    return String(value || '')
      .split(',')
      .map((part) => {
        const pieces = part.trim().split(/\s+/);
        if (!pieces[0]) return '';
        pieces[0] = absoluteUrl(pieces[0], baseUrl);
        return pieces.join(' ');
      })
      .filter(Boolean)
      .join(', ');
  }

  function rewriteCssText(value, baseUrl) {
    return String(value || '')
      .replace(
        /url\(\s*(['"]?)([^'"\)]+)\1\s*\)/gi,
        (match, quote, url) => {
          if (/^(data:|blob:|#|var\()/i.test(url.trim())) return match;
          return `url("${absoluteUrl(url.trim(), baseUrl)}")`;
        },
      )
      .replace(
        /@import\s+(?:url\(\s*)?(['"])([^'"]+)\1\s*\)?/gi,
        (match, quote, url) => {
          if (/^(data:|blob:)/i.test(url.trim())) return match;
          return `@import url("${absoluteUrl(url.trim(), baseUrl)}")`;
        },
      );
  }

  function rewriteInlineStyle(value, baseUrl) {
    return rewriteCssText(value, baseUrl);
  }

  function normalizeDomUrls(root, baseUrl) {
    if (!root?.querySelectorAll) return;
    const nodes = [root, ...root.querySelectorAll('*')];
    for (const node of nodes) {
      for (const name of ['src', 'href', 'action', 'poster', 'data-src']) {
        if (node.hasAttribute?.(name)) rewriteUrlAttribute(node, name, baseUrl);
      }
      if (node.hasAttribute?.('srcset')) {
        node.setAttribute('srcset', rewriteSrcset(node.getAttribute('srcset'), baseUrl));
      }
      if (node.hasAttribute?.('data-srcset')) {
        node.setAttribute('data-srcset', rewriteSrcset(node.getAttribute('data-srcset'), baseUrl));
      }
      if (node.hasAttribute?.('style')) {
        node.setAttribute('style', rewriteInlineStyle(node.getAttribute('style'), baseUrl));
      }
    }
  }

  function assetUrl(node, parsed) {
    const value = node?.getAttribute?.('href') || node?.getAttribute?.('src') || '';
    return value ? absoluteUrl(value, parsed.baseUrl) : '';
  }

  function assetKey(node, parsed, config) {
    if (!node) return '';
    const scope = assetScope(node, config);
    if (node.tagName === 'LINK') {
      return `link:${scope}:${String(node.rel || '')}:${assetUrl(node, parsed)}:${node.media || ''}`;
    }
    if (node.tagName === 'SCRIPT') {
      const src = assetUrl(node, parsed);
      const content = src ? '' : String(node.textContent || '').trim();
      return `script:${scope}:${node.type || 'classic'}:${src || content}`;
    }
    if (node.tagName === 'STYLE') {
      return `style:${scope}:${String(node.textContent || '').trim()}`;
    }
    return `${node.tagName.toLowerCase()}:${scope}:${String(node.outerHTML || '')}`;
  }

  function collectAssets(parsed, config, trace) {
    const headNodes = Array.from(parsed.headDoc.head.children || []);
    const bodyScripts = Array.from(parsed.doc.body?.querySelectorAll?.('script') || []);
    const all = [...headNodes, ...bodyScripts];
    const seen = new Set();
    const assets = [];

    for (const node of all) {
      if (isIgnoredAsset(node, config)) continue;
      const accepted = isStylesheet(node)
        || isPreload(node)
        || isInlineStyle(node)
        || isExecutableScript(node);
      if (!accepted) continue;

      const key = assetKey(node, parsed, config);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      assets.push({
        node,
        key,
        scope: assetScope(node, config),
        url: assetUrl(node, parsed),
        kind: isStylesheet(node)
          ? 'stylesheet'
          : isPreload(node)
            ? 'preload'
            : isInlineStyle(node)
              ? 'inline-style'
              : node.getAttribute('type') === 'module'
                ? 'module'
                : 'classic-script',
      });
      trace.assets.discovered.push({ key, scope: assetScope(node, config) });
    }

    return assets;
  }

  function existingAsset(asset, parsed, config) {
    const candidates = [
      ...D.head.querySelectorAll('link[href], style, script[src], script[data-rn-inline-key]'),
      ...D.body.querySelectorAll('script[src][data-rn-asset-scope], script[src][data-rn-page-script]'),
    ];
    return candidates.find((node) => assetKey(node, parsed, config) === asset.key) || null;
  }

  function headMetadataKey(node, parsed) {
    if (!node?.tagName) return '';
    const tag = node.tagName.toLowerCase();
    if (tag === 'meta') {
      if (node.hasAttribute('charset')) return 'meta:charset';
      const name = node.getAttribute('name');
      if (name) return `meta:name:${String(name).toLowerCase()}`;
      const property = node.getAttribute('property');
      if (property) return `meta:property:${String(property).toLowerCase()}`;
      const httpEquiv = node.getAttribute('http-equiv');
      if (httpEquiv) return `meta:http-equiv:${String(httpEquiv).toLowerCase()}`;
    }
    if (tag === 'link') {
      const rel = String(node.getAttribute('rel') || '').trim().toLowerCase();
      if (!rel) return '';
      if (rel.split(/\s+/).includes('canonical')) return 'link:canonical';
      const hreflang = String(node.getAttribute('hreflang') || '').toLowerCase();
      const type = String(node.getAttribute('type') || '').toLowerCase();
      return `link:${rel}:${hreflang}:${type}:${assetUrl(node, parsed)}`;
    }
    return '';
  }

  function isHeadMetadataNode(node, config) {
    if (!node?.tagName) return false;
    if (
      isStylesheet(node)
      || isPreload(node)
      || isInlineStyle(node)
      || isExecutableScript(node)
    ) return false;
    const tag = node.tagName.toLowerCase();
    if (tag === 'title' || tag === 'base') return false;
    if (
      node.hasAttribute(config.head.attr || 'data-rn-head')
      || node.hasAttribute(config.head.manageAttr || 'data-rn-spa-head')
    ) return true;
    if (tag === 'link') {
      return String(node.getAttribute('rel') || '')
        .toLowerCase()
        .split(/\s+/)
        .includes('canonical');
    }
    return false;
  }

  function reconcileHeadMetadata(parsed, config, trace) {
    if (config.head.enabled === false || !parsed?.headDoc?.head) return;
    const incoming = [];
    const incomingKeys = new Set();

    for (const node of Array.from(parsed.headDoc.head.children || [])) {
      if (!isHeadMetadataNode(node, config)) continue;
      const key = headMetadataKey(node, parsed);
      if (!key || incomingKeys.has(key)) continue;
      incomingKeys.add(key);
      incoming.push({ node, key });
    }

    const currentCandidates = Array.from(D.head.children || []);
    const currentByKey = new Map();
    for (const node of currentCandidates) {
      const key = headMetadataKey(node, { baseUrl: G.location.href });
      if (key && !currentByKey.has(key)) currentByKey.set(key, node);
    }

    for (const entry of incoming) {
      const current = currentByKey.get(entry.key);
      const destination = current || D.createElement(entry.node.tagName.toLowerCase());
      const desired = Object.fromEntries(
        Array.from(entry.node.attributes || [])
          .filter((attribute) => !/^on/i.test(attribute.name))
          .map((attribute) => [attribute.name, attribute.value]),
      );

      syncAttributes(destination, desired, {
        prefixes: ['data-', 'aria-'],
        exact: Array.from(new Set([
          ...Object.keys(desired),
          'name', 'property', 'content', 'rel', 'href', 'hreflang',
          'type', 'media', 'charset', 'http-equiv',
        ])),
      });

      if (destination.hasAttribute('href')) {
        destination.setAttribute(
          'href',
          absoluteUrl(entry.node.getAttribute('href'), parsed.baseUrl),
        );
      }
      destination.setAttribute(HEAD_MANAGED_ATTR, entry.key);
      if (!current) D.head.appendChild(destination);
    }

    for (const node of Array.from(D.head.querySelectorAll(`[${HEAD_MANAGED_ATTR}]`))) {
      const key = node.getAttribute(HEAD_MANAGED_ATTR) || '';
      if (!incomingKeys.has(key)) node.remove();
    }

    trace?.log?.('head:metadata', {
      incoming: incoming.length,
      keys: Array.from(incomingKeys),
    });
  }

  function waitForEvent(node, timeoutMs, description, signal = null) {
    if (!node) return Promise.resolve({ skipped: true });
    if (signal?.aborted) {
      return Promise.reject(signal.reason || abortError(`${description} aborted.`));
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let abortHandler = null;
      const finish = (result, error = null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        node.removeEventListener('load', onLoad);
        node.removeEventListener('error', onError);
        if (abortHandler) signal?.removeEventListener?.('abort', abortHandler);
        if (error) reject(error);
        else resolve(result);
      };
      const onLoad = () => finish({ loaded: true });
      const onError = () => finish(null, new Error(`Failed to load ${description}`));
      const timer = setTimeout(
        () => finish(null, new Error(`Timed out loading ${description}`)),
        timeoutMs,
      );
      if (signal) {
        abortHandler = () => finish(
          null,
          signal.reason || abortError(`${description} aborted.`),
        );
        signal.addEventListener('abort', abortHandler, { once: true });
      }
      node.addEventListener('load', onLoad, { once: true });
      node.addEventListener('error', onError, { once: true });
    });
  }

  function copyAssetAttributes(source, destination, parsed) {
    copySafeAttributes(source, destination);
    if (destination.hasAttribute('href')) {
      destination.setAttribute('href', assetUrl(source, parsed));
    }
    if (destination.hasAttribute('src')) {
      destination.setAttribute('src', assetUrl(source, parsed));
    }
  }

  async function ensurePreload(asset, parsed, config, trace, transaction = null) {
    const existing = existingAsset(asset, parsed, config);
    if (existing) {
      trace.assets.reused.push(asset.key);
      return existing;
    }
    const clone = D.createElement('link');
    copyAssetAttributes(asset.node, clone, parsed);
    clone.setAttribute(config.assets.scopeAttr, asset.scope);
    D.head.appendChild(clone);
    transaction?.createdAssets?.push?.(clone);
    trace.assets.loaded.push(asset.key);
    return clone;
  }

  async function ensureStylesheet(asset, parsed, config, trace, transaction = null, signal = null) {
    const existing = existingAsset(asset, parsed, config);
    if (existing) {
      trace.assets.reused.push(asset.key);
      if (existing.sheet) return existing;
      await waitForEvent(
        existing,
        config.assets.styleTimeoutMs,
        `stylesheet ${existing.href || asset.url}`,
        signal,
      );
      return existing;
    }

    const clone = D.createElement('link');
    copyAssetAttributes(asset.node, clone, parsed);
    clone.setAttribute(config.assets.scopeAttr, asset.scope);
    const completion = waitForEvent(
      clone,
      config.assets.styleTimeoutMs,
      `stylesheet ${clone.href || asset.url}`,
      signal,
    );
    D.head.appendChild(clone);
    transaction?.createdAssets?.push?.(clone);
    await completion;
    trace.assets.loaded.push(asset.key);
    return clone;
  }

  async function ensureInlineStyle(asset, parsed, config, trace, transaction = null) {
    const existing = existingAsset(asset, parsed, config);
    if (existing) {
      trace.assets.reused.push(asset.key);
      return existing;
    }
    if (config.head.allowInlineStyles === false) {
      trace.assets.skipped.push({ key: asset.key, reason: 'inline-style-disabled' });
      return null;
    }
    const clone = D.createElement('style');
    copySafeAttributes(asset.node, clone);
    clone.textContent = rewriteCssText(asset.node.textContent || '', parsed.baseUrl);
    clone.setAttribute(config.assets.scopeAttr, asset.scope);
    D.head.appendChild(clone);
    transaction?.createdAssets?.push?.(clone);
    trace.assets.loaded.push(asset.key);
    return clone;
  }

  function rollbackPreparedAssets(prepared, trace) {
    for (const node of prepared?.createdAssets || []) {
      try {
        if (node?.isConnected) node.remove();
        trace?.assets?.removed?.push?.(
          node?.getAttribute?.('href')
          || node?.getAttribute?.('src')
          || node?.tagName
          || 'prepared-asset',
        );
      } catch {}
    }
    if (prepared?.createdAssets) prepared.createdAssets.length = 0;
  }

  function retireStaleAssets(incomingKeys, config, trace, layoutChanged = false) {
    const selector = `[${config.assets.scopeAttr}="page"], [${config.assets.scopeAttr}="layout"]`;
    for (const node of D.querySelectorAll(selector)) {
      const scope = node.getAttribute(config.assets.scopeAttr);
      if (scope === 'layout' && !layoutChanged) continue;
      const pseudoParsed = { baseUrl: G.location.href };
      const key = assetKey(node, pseudoParsed, config);
      if (incomingKeys.has(key)) continue;
      node.remove();
      trace.assets.removed.push(key);
    }
  }

  function extractExecutableScripts(root) {
    const scripts = [];
    if (!root?.querySelectorAll) return scripts;
    for (const script of root.querySelectorAll('script')) {
      if (isExecutableScript(script)) {
        scripts.push(script.cloneNode(true));
        script.remove();
      }
    }
    return scripts;
  }

  async function withLegacyDomReady(fn) {
    const original = D.addEventListener;
    const captured = [];
    D.addEventListener = function patched(type, listener, options) {
      if (String(type) === 'DOMContentLoaded' && typeof listener === 'function') {
        captured.push({ listener, options });
        return undefined;
      }
      return original.call(this, type, listener, options);
    };

    try {
      const result = await fn();
      for (const entry of captured) {
        await Promise.resolve().then(() => {
          entry.listener.call(D, new Event('DOMContentLoaded'));
        });
      }
      return result;
    } finally {
      D.addEventListener = original;
    }
  }

  async function executeClassicScript(asset, parsed, config, trace, navigationId, signal = null) {
    if (signal?.aborted) throw signal.reason || abortError('Script execution aborted.');

    if (isInlineScript(asset.node)) {
      const allowed = config.head.allowInlineScripts === true
        || config.assets.allowInlineScripts === true;
      if (!allowed) {
        trace.assets.skipped.push({ key: asset.key, reason: 'inline-script-disabled' });
        return null;
      }
    }

    const existing = existingAsset(asset, parsed, config);
    const reload = asset.node.hasAttribute(config.assets.reloadAttr);

    // Persistent and layout-scoped scripts are executable shell assets. Once
    // present in the current document they must not run again on every page
    // transition. Page-scoped scripts, on the other hand, intentionally run
    // for every destination mount.
    if (existing && asset.scope !== 'page' && !reload) {
      trace.assets.reused.push(asset.key);
      return existing;
    }

    if (existing && asset.scope === 'page') {
      try { existing.remove(); } catch {}
    }

    return withLegacyDomReady(() => new Promise((resolve, reject) => {
      const script = D.createElement('script');
      copyAssetAttributes(asset.node, script, parsed);
      script.setAttribute(config.assets.scopeAttr, asset.scope);
      script.dataset.rnNavigationId = String(navigationId);
      if (!asset.url) {
        script.dataset.rnInlineKey = asset.key;
        script.textContent = asset.node.textContent || '';
      }
      // Dynamically inserted classic scripts default to async=true. Preserve an
      // explicit destination `async` attribute, otherwise force browser-like
      // document order. Scripts are still appended and awaited sequentially.
      if (!asset.node.hasAttribute('async')) script.async = false;

      let settled = false;
      let timer = null;
      let abortHandler = null;
      const finish = (error = null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        script.removeEventListener('load', done);
        script.removeEventListener('error', fail);
        if (abortHandler) signal?.removeEventListener?.('abort', abortHandler);
        if (error) {
          trace.scriptsFailed.push(asset.url || asset.key);
          if (config.assets.failFast !== false) reject(error);
          else resolve(script);
          return;
        }
        trace.scriptsExecuted.push(asset.url || asset.key);
        resolve(script);
      };
      const done = () => finish();
      const fail = () => finish(
        new Error(`Failed to execute script ${asset.url || asset.key}`),
      );

      if (asset.url) {
        script.addEventListener('load', done, { once: true });
        script.addEventListener('error', fail, { once: true });
        timer = setTimeout(fail, config.assets.scriptTimeoutMs);
      }
      if (signal) {
        abortHandler = () => {
          try { script.remove(); } catch {}
          finish(signal.reason || abortError('Script execution aborted.'));
        };
        signal.addEventListener('abort', abortHandler, { once: true });
      }

      (D.body || D.head).appendChild(script);
      if (!asset.url) done();
    }));
  }

  async function executeModuleScript(asset, parsed, config, trace, navigationId, signal = null) {
    if (signal?.aborted) throw signal.reason || abortError('Module execution aborted.');

    const moduleName = String(
      asset.node.getAttribute(config.assets.pageModuleAttr)
      || asset.node.dataset.rnPageModule
      || '',
    ).trim();
    const importDirectly = asset.node.hasAttribute('data-rn-import-module');
    const reload = asset.node.hasAttribute(config.assets.reloadAttr);

    if (importDirectly && asset.url && !asset.node.getAttribute('integrity')) {
      const url = new URL(asset.url);
      if (reload) url.searchParams.set('__rn_nav', String(navigationId));
      const namespace = await import(url.href);
      if (signal?.aborted) throw signal.reason || abortError('Module execution aborted.');
      if (moduleName) RawNode.sdspa.registerPageModule(moduleName, namespace);
      trace.scriptsExecuted.push(url.href);
      return namespace;
    }

    const existing = existingAsset(asset, parsed, config);
    if (existing && asset.scope !== 'page' && !reload) {
      trace.assets.reused.push(asset.key);
      return existing;
    }

    if (existing && asset.scope === 'page') {
      try { existing.remove(); } catch {}
    }

    return new Promise((resolve, reject) => {
      const script = D.createElement('script');
      copyAssetAttributes(asset.node, script, parsed);
      script.type = 'module';
      script.setAttribute(config.assets.scopeAttr, asset.scope);
      script.dataset.rnNavigationId = String(navigationId);
      if (!asset.url) script.textContent = asset.node.textContent || '';

      let settled = false;
      let timer = null;
      let abortHandler = null;
      const finish = (error = null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        script.removeEventListener('load', complete);
        script.removeEventListener('error', fail);
        if (abortHandler) signal?.removeEventListener?.('abort', abortHandler);
        if (error) {
          trace.scriptsFailed.push(asset.url || asset.key);
          if (config.assets.failFast !== false) reject(error);
          else resolve(script);
          return;
        }
        trace.scriptsExecuted.push(asset.url || asset.key);
        resolve(script);
      };
      const complete = () => finish();
      const fail = () => finish(
        new Error(`Failed to execute module ${asset.url || asset.key}`),
      );
      if (asset.url) {
        script.addEventListener('load', complete, { once: true });
        script.addEventListener('error', fail, { once: true });
        timer = setTimeout(fail, config.assets.scriptTimeoutMs);
      }
      if (signal) {
        abortHandler = () => {
          try { script.remove(); } catch {}
          finish(signal.reason || abortError('Module execution aborted.'));
        };
        signal.addEventListener('abort', abortHandler, { once: true });
      }
      (D.body || D.head).appendChild(script);
      if (!asset.url) complete();
    });
  }

  async function executeScripts(assets, parsed, config, trace, navigationId, signal = null) {
    const scripts = assets.filter((asset) => (
      asset.kind === 'classic-script' || asset.kind === 'module'
    ));

    const loaded = [];
    for (const asset of scripts) {
      try {
        const result = asset.kind === 'module'
          ? await executeModuleScript(asset, parsed, config, trace, navigationId, signal)
          : await executeClassicScript(asset, parsed, config, trace, navigationId, signal);
        loaded.push(result);
      } catch (error) {
        trace.assets.failed.push({ key: asset.key, message: error.message });
        throw error;
      }
    }
    return loaded;
  }

  function pageModuleRegistry() {
    if (!(RawNode[REGISTRY_KEY] instanceof Map)) RawNode[REGISTRY_KEY] = new Map();
    return RawNode[REGISTRY_KEY];
  }

  function cssImageUrls(value, baseUrl) {
    const out = [];
    String(value || '').replace(
      /url\(\s*(['"]?)([^'"\)]+)\1\s*\)/gi,
      (match, quote, url) => {
        const normalized = String(url || '').trim();
        if (normalized && !/^(data:|blob:|#|var\()/i.test(normalized)) {
          out.push(absoluteUrl(normalized, baseUrl));
        }
        return match;
      },
    );
    return Array.from(new Set(out));
  }

  async function waitForCriticalImages(root, config, trace) {
    if (config.assets.waitForCriticalImages === false || !root?.querySelectorAll) return;
    const images = Array.from(root.querySelectorAll(
      `img[${config.assets.criticalImageAttr}], img[fetchpriority="high"], img:not([loading="lazy"])`,
    ));

    const imageTasks = images.map(async (image) => {
      if (image.complete && image.naturalWidth > 0) return;
      try {
        if (typeof image.decode === 'function') {
          await Promise.race([
            image.decode(),
            new Promise((_, reject) => setTimeout(
              () => reject(new Error(`Image timeout: ${image.currentSrc || image.src}`)),
              config.assets.imageTimeoutMs,
            )),
          ]);
        } else {
          await waitForEvent(
            image,
            config.assets.imageTimeoutMs,
            `image ${image.currentSrc || image.src}`,
          );
        }
      } catch (error) {
        trace.assets.failed.push({
          key: `image:${image.currentSrc || image.src}`,
          message: error.message,
        });
        if (config.assets.failFast === true && image.hasAttribute(config.assets.criticalImageAttr)) {
          throw error;
        }
      }
    });

    const backgroundElements = Array.from(root.querySelectorAll(
      `[${config.assets.criticalBackgroundAttr}]`,
    ));
    const backgroundUrls = Array.from(new Set(
      backgroundElements.flatMap((element) => {
        const inline = element.getAttribute('style') || '';
        let computed = '';
        try { computed = G.getComputedStyle(element).backgroundImage || ''; } catch {}
        return [
          ...cssImageUrls(inline, G.location.href),
          ...cssImageUrls(computed, G.location.href),
        ];
      }),
    ));

    const backgroundTasks = backgroundUrls.map((url) => new Promise((resolve, reject) => {
      const image = new Image();
      let settled = false;
      const finish = (error = null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        image.onload = null;
        image.onerror = null;
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(
        () => finish(new Error(`Background image timeout: ${url}`)),
        config.assets.imageTimeoutMs,
      );
      image.onload = () => finish();
      image.onerror = () => finish(new Error(`Background image failed: ${url}`));
      image.src = url;
    }).catch((error) => {
      trace.assets.failed.push({ key: `background:${url}`, message: error.message });
      if (config.assets.failFast === true) throw error;
    }));

    await Promise.all([...imageTasks, ...backgroundTasks]);
  }

  function syncDocumentState(parsed, meta) {
    const htmlAttributes = meta.htmlAttributes || {};
    const bodyAttributes = meta.bodyAttributes || {};
    syncAttributes(D.documentElement, htmlAttributes, {
      preserve: ['data-bs-theme', 'data-theme-preference'],
      exact: ['class', 'lang', 'dir'],
    });
    syncAttributes(D.body, bodyAttributes, {
      exact: ['class', 'dir'],
    });
  }

  function copyTargetState(current, incoming) {
    if (!current || !incoming) return;
    const attributes = Object.fromEntries(
      Array.from(incoming.attributes || [])
        .filter((attribute) => !/^on/i.test(attribute.name))
        .map((attribute) => [attribute.name, attribute.value]),
    );
    syncAttributes(current, attributes, {
      exact: ['class', 'id', 'role'],
    });
  }

  function replaceTarget(current, incoming, useMorph) {
    if (!current || !incoming) return false;
    if (useMorph) {
      const morph = RawNode?.dom?.morph || RawNode?.morph || G.rawnodelivedom?.morph;
      if (typeof morph === 'function') {
        morph(current, incoming);
        copyTargetState(current, incoming);
        return true;
      }
    }
    copyTargetState(current, incoming);
    current.replaceChildren(...Array.from(incoming.childNodes).map((node) => node.cloneNode(true)));
    return true;
  }

  function applyTitle(meta) {
    if (meta.titleStrategy === 'client') return;
    if (meta.title) D.title = meta.title;
  }

  function dispatchLegacyEvents(config, detail) {
    for (const name of asArray(config.lifecycle.legacyEvents)) {
      D.dispatchEvent(new CustomEvent(name, { detail }));
    }
  }

  function captureScroll() {
    return { x: G.scrollX || 0, y: G.scrollY || 0 };
  }

  function restoreScroll(position) {
    try { G.scrollTo(position?.x || 0, position?.y || 0); } catch {}
  }

  function focusDestination(target, config) {
    if (config.scroll.focusTarget === false || !target) return;
    const focusable = target.querySelector?.('[autofocus]') || target;
    if (!focusable.hasAttribute?.('tabindex') && focusable === target) {
      focusable.setAttribute?.('tabindex', '-1');
    }
    try { focusable.focus?.({ preventScroll: true }); } catch {}
  }

  class RawNodeSdspaRuntime {
    constructor(options = {}) {
      this.__runtime = true;
      this.version = RUNTIME_VERSION;
      this.config = deepMerge(DEFAULTS, RawNode.sdspaConfig || {}, options || {});
      this.started = false;
      this.navigationSequence = 0;
      this.currentNavigation = null;
      this.commitQueue = Promise.resolve();
      this.scrollPositions = new Map();
      this.mountedModules = [];
      this.pageAbortController = null;
      this.currentPageContext = null;
      this.initialMountPromise = null;
      this.traces = [];
      this.onClick = this.onClick.bind(this);
      this.onSubmit = this.onSubmit.bind(this);
      this.onPopState = this.onPopState.bind(this);
    }

    configure(options = {}) {
      this.config = deepMerge(this.config, options || {});
      RawNode.sdspaConfig = deepMerge(RawNode.sdspaConfig || {}, options || {});
      return this;
    }

    rememberTrace(trace) {
      this.traces.push(trace.toJSON());
      const limit = Number(this.config.trace?.historyLimit || 50);
      if (this.traces.length > limit) this.traces.splice(0, this.traces.length - limit);
      if (this.config.trace?.console || this.config.debug) {
        console.groupCollapsed(`[RawNode SDSPA] ${trace.status}: ${trace.destinationUrl}`);
        console.table(trace.toJSON());
        console.groupEnd();
      }
    }

    diagnostics() {
      return {
        version: this.version,
        started: this.started,
        currentNavigation: this.currentNavigation
          ? {
              id: this.currentNavigation.id,
              url: this.currentNavigation.url,
            }
          : null,
        mountedModules: this.mountedModules.map((entry) => entry.name),
        registeredModules: Array.from(pageModuleRegistry().keys()),
        traces: [...this.traces],
        config: this.config,
        preservedAssetAttributes: [...PRESERVED_ASSET_ATTRIBUTES],
      };
    }

    registerPageModule(name, module) {
      const key = String(name || '').trim();
      if (!key) throw new TypeError('Page module name is required.');
      const normalized = typeof module === 'function'
        ? { mount: module }
        : module;
      if (!normalized || typeof normalized !== 'object') {
        throw new TypeError(`Invalid page module '${key}'.`);
      }
      pageModuleRegistry().set(key, normalized);
      return normalized;
    }

    unregisterPageModule(name) {
      return pageModuleRegistry().delete(String(name || '').trim());
    }

    // Compatibility alias for older page runtimes. New code should use the
    // explicit page-module terminology, but both names share one lifecycle.
    registerInitializer(name, initializer) {
      return this.registerPageModule(name, initializer);
    }

    unregisterInitializer(name) {
      return this.unregisterPageModule(name);
    }

    get pageSignal() {
      return this.pageAbortController?.signal || null;
    }

    async unmountCurrent(context, trace) {
      const entries = [...this.mountedModules].reverse();
      this.mountedModules = [];

      event('page:unmount', {
        ...context,
        modules: entries.map((entry) => entry.name),
      });

      try {
        this.pageAbortController?.abort(
          new DOMException('The SDSPA page was unmounted.', 'AbortError'),
        );
      } catch {}
      this.pageAbortController = null;
      this.currentPageContext = null;

      for (const entry of entries) {
        try {
          const operation = typeof entry.cleanup === 'function'
            ? () => entry.cleanup(context)
            : typeof entry.module?.unmount === 'function'
              ? () => entry.module.unmount(context)
              : null;

          if (operation) {
            await awaitWithTimeout(
              Promise.resolve().then(operation),
              this.config.lifecycle.unmountTimeoutMs,
              `SDSPA unmount '${entry.name}'`,
              context?.navigationSignal || null,
            );
          }
          trace.cleanupHooksExecuted.push(entry.name);
        } catch (error) {
          trace.initializersFailed.push({
            name: `${entry.name}:unmount`,
            message: error.message,
          });
          if (this.config.assets.failFast === true) throw error;
        }
      }
    }

    async mountModules(names, context, trace) {
      const registry = pageModuleRegistry();
      const mounted = [];

      try {
        const ordered = asArray(names)
          .map((name, index) => ({
            name,
            index,
            module: registry.get(name),
          }))
          .sort((a, b) => (
            Number(b.module?.priority || 0) - Number(a.module?.priority || 0)
            || a.index - b.index
          ));

        for (const entry of ordered) {
          const name = entry.name;
          const module = entry.module;
          if (!module) {
            const error = new Error(`SDSPA page module '${name}' is not registered.`);
            error.code = 'SDSPA_PAGE_MODULE_MISSING';
            trace.initializersFailed.push({ name, message: error.message });
            if (this.config.lifecycle.modulesRequired === true) throw error;
            continue;
          }

          if (typeof module.match === 'function' && !module.match(context)) {
            trace.assets.skipped.push({
              key: `module:${name}`,
              reason: 'module-match-false',
            });
            continue;
          }

          const cleanup = typeof module.mount === 'function'
            ? await awaitWithTimeout(
                Promise.resolve().then(() => module.mount(context)),
                this.config.lifecycle.mountTimeoutMs,
                `SDSPA mount '${name}'`,
                context?.navigationSignal || context?.signal || null,
              )
            : null;
          mounted.push({ name, module, cleanup });
          trace.initializersExecuted.push(name);
        }
      } catch (error) {
        for (const entry of [...mounted].reverse()) {
          try {
            const operation = typeof entry.cleanup === 'function'
              ? () => entry.cleanup(context)
              : typeof entry.module?.unmount === 'function'
                ? () => entry.module.unmount(context)
                : null;
            if (operation) {
              await awaitWithTimeout(
                Promise.resolve().then(operation),
                this.config.lifecycle.unmountTimeoutMs,
                `SDSPA rollback unmount '${entry.name}'`,
                null,
              );
            }
          } catch {}
        }
        throw error;
      }

      this.mountedModules = mounted;
      return mounted;
    }

    initialPageModules() {
      const target = nodeFromSelector(D, this.config.target) || D.body;
      return Array.from(new Set([
        ...asArray(target?.dataset?.rnPageModules),
        ...Array.from(D.querySelectorAll(`[${this.config.assets.pageModuleAttr}]`))
          .map((node) => node.getAttribute(this.config.assets.pageModuleAttr))
          .filter(Boolean),
      ]));
    }

    async mountInitialPage() {
      if (this.initialMountPromise) return this.initialMountPromise;

      this.initialMountPromise = (async () => {
        const target = nodeFromSelector(D, this.config.target) || D.body;
        const modules = this.initialPageModules();
        const controller = new AbortController();
        this.pageAbortController = controller;

        const trace = new NavigationTrace(
          this,
          0,
          G.location.href,
          G.location.href,
          { source: 'initial' },
        );
        trace.stage('initial:mount');

        const context = {
          initial: true,
          navigationId: 0,
          sourceUrl: G.location.href,
          destinationUrl: G.location.href,
          url: new URL(G.location.href),
          target,
          targetElement: target,
          document: D,
          window: G,
          signal: controller.signal,
          navigationSignal: null,
          runtime: this,
          meta: {
            target: this.config.target,
            layoutTarget: this.config.layoutTarget,
            layout: currentLayoutKey(this.config),
            pageModules: modules,
            build: currentBuild(),
          },
          manifest: null,
          trace,
        };
        this.currentPageContext = context;

        try {
          await this.mountModules(modules, context, trace);
          dispatchLegacyEvents(this.config, context);
          await waitForCriticalImages(target, this.config, trace);
          trace.finish('success');
          event('page:ready', context);
          return context;
        } catch (error) {
          trace.finish('failed', error);
          event('error', {
            navigationId: 0,
            url: G.location.href,
            error,
            trace: trace.toJSON(),
          });
          console.error('[RawNode SDSPA] Initial page mount failed.', error);
          throw error;
        }
      })();

      return this.initialMountPromise;
    }

    start() {
      if (this.started || this.config.enabled === false) return this;
      if (this.config.navigation.interceptLinks !== false) {
        D.addEventListener('click', this.onClick, true);
      }
      if (this.config.navigation.interceptForms !== false) {
        D.addEventListener('submit', this.onSubmit, false);
      }
      if (this.config.history.enabled !== false) {
        G.addEventListener('popstate', this.onPopState);
      }
      try {
        history.replaceState(
          { ...(history.state || {}), rnSdspa: true },
          '',
          G.location.href,
        );
      } catch {}
      markExistingAssets(this.config);
      this.started = true;
      event('ready', { runtime: this, version: this.version });
      this.mountInitialPage().catch(() => {});
      return this;
    }

    stop() {
      if (!this.started) return this;
      D.removeEventListener('click', this.onClick, true);
      D.removeEventListener('submit', this.onSubmit, false);
      G.removeEventListener('popstate', this.onPopState);
      this.currentNavigation?.controller?.abort();
      this.started = false;
      return this;
    }

    onClick(nativeEvent) {
      const anchor = findAnchor(nativeEvent.target);
      if (shouldIgnoreLink(anchor, nativeEvent, this.config)) return;
      nativeEvent.preventDefault();
      this.navigate(anchor.href, { source: 'link' }).catch((error) => {
        this.handleError(error, anchor.href);
      });
    }

    onSubmit(nativeEvent) {
      const form = nativeEvent.target;
      if (shouldIgnoreForm(form, nativeEvent, this.config)) return;
      const request = serializeForm(form);
      if (!request) return;
      nativeEvent.preventDefault();
      this.navigate(request.url.href, {
        source: 'form',
        method: request.method,
        body: request.body,
      }).catch((error) => this.handleError(error, request.url.href));
    }

    onPopState() {
      this.navigate(G.location.href, {
        source: 'popstate',
        replace: true,
        popstate: true,
      }).catch((error) => this.handleError(error, G.location.href));
    }

    assertCurrent(id) {
      if (!this.currentNavigation || this.currentNavigation.id !== id) {
        const error = new DOMException('Stale SDSPA navigation.', 'AbortError');
        error.code = 'SDSPA_STALE_NAVIGATION';
        throw error;
      }
    }

    async prepareDestination(url, options, navigation, trace) {
      trace.stage('fetch');
      const requestUrl = new URL(url.href);
      requestUrl.searchParams.set('__rawnode_sdspa', '1');
      const method = String(options.method || 'GET').toUpperCase();
      const response = await fetch(requestUrl.href, {
        method,
        body: method === 'GET' || method === 'HEAD' ? undefined : options.body,
        headers: { ...REQUEST_HEADERS, ...(options.headers || {}) },
        credentials: this.config.fetch.credentials,
        redirect: this.config.fetch.redirect,
        cache: this.config.fetch.cache,
        signal: navigation.controller.signal,
      });

      trace.responseStatus = response.status;
      trace.responseContentType = response.headers.get('content-type') || '';
      if (!response.ok) {
        const error = new Error(`SDSPA navigation failed with HTTP ${response.status}.`);
        error.code = 'SDSPA_HTTP_ERROR';
        error.response = response;
        throw error;
      }
      if (!/text\/html|application\/xhtml\+xml/i.test(trace.responseContentType)) {
        const error = new Error(
          `SDSPA expected HTML, received '${trace.responseContentType || 'unknown'}'.`,
        );
        error.code = 'SDSPA_CONTENT_TYPE_INVALID';
        throw error;
      }

      trace.stage('parse');
      const html = await response.text();
      this.assertCurrent(navigation.id);
      const parsed = parsePayload(html, response.url || url.href);
      const meta = responseMeta(parsed, response, this.config);
      trace.responseMode = parsed.headDoc ? 'head-template+body' : 'document';
      trace.sourceLayout = currentLayoutKey(this.config);
      trace.destinationLayout = String(meta.layout || '').trim();

      const incomingRuntime = readRuntimeConfig(parsed.doc);
      if (incomingRuntime?.sdspa) this.configure(incomingRuntime.sdspa);
      if (incomingRuntime?.app) RawNode.app = deepMerge(RawNode.app || {}, incomingRuntime.app);

      if (
        trace.sourceLayout
        && trace.destinationLayout
        && trace.sourceLayout !== trace.destinationLayout
      ) {
        const error = new Error(
          `SDSPA layout mismatch: '${trace.sourceLayout}' -> '${trace.destinationLayout}'.`,
        );
        error.code = 'SDSPA_LAYOUT_MISMATCH';
        error.fullReload = this.config.navigation.layoutMismatchStrategy !== 'error';
        throw error;
      }

      const currentShellBuild = currentBuild();
      if (currentShellBuild && meta.build && currentShellBuild !== meta.build) {
        const error = new Error(
          `SDSPA shell build changed: '${currentShellBuild}' -> '${meta.build}'.`,
        );
        error.code = 'SDSPA_BUILD_MISMATCH';
        error.fullReload = this.config.navigation.buildMismatchStrategy !== 'error';
        throw error;
      }

      trace.stage('assets:discover');
      const assets = this.config.assets.enabled === false
        ? []
        : collectAssets(parsed, this.config, trace);

      return {
        response,
        parsed,
        meta,
        assets,
        createdAssets: [],
      };
    }

    async prepareAssets(prepared, navigation, trace) {
      trace.stage('assets:load-styles');
      const { parsed, assets } = prepared;
      const preloads = assets.filter((asset) => asset.kind === 'preload');
      const styles = assets.filter((asset) => (
        asset.kind === 'stylesheet' || asset.kind === 'inline-style'
      ));

      for (const asset of preloads) {
        try { await ensurePreload(asset, parsed, this.config, trace, prepared); }
        catch (error) {
          trace.assets.failed.push({ key: asset.key, message: error.message });
          if (this.config.assets.failFast === true) throw error;
        }
      }

      const promises = styles.map(async (asset) => {
        try {
          return asset.kind === 'stylesheet'
            ? await ensureStylesheet(asset, parsed, this.config, trace, prepared, navigation.controller.signal)
            : await ensureInlineStyle(asset, parsed, this.config, trace, prepared);
        } catch (error) {
          trace.assets.failed.push({ key: asset.key, message: error.message });
          if (this.config.assets.failFast === true) throw error;
          return null;
        }
      });

      if (this.config.assets.waitForStyles !== false) {
        await Promise.all(promises);
      }
    }

    async commitDestination(url, options, navigation, prepared, trace) {
      return this.commitQueue = this.commitQueue.then(async () => {
        this.assertCurrent(navigation.id);
        const { parsed, meta, assets, response } = prepared;
        const currentTarget = nodeFromSelector(D, meta.target);
        const incomingTarget = nodeFromSelector(parsed.doc, meta.target);
        if (!currentTarget || !incomingTarget) {
          const error = new Error(`SDSPA target '${meta.target}' was not found.`);
          error.code = 'SDSPA_TARGET_MISSING';
          throw error;
        }

        normalizeDomUrls(incomingTarget, parsed.baseUrl);
        const targetScripts = extractExecutableScripts(incomingTarget);
        for (const node of targetScripts) {
          const key = assetKey(node, parsed, this.config);
          if (assets.some((asset) => asset.key === key)) continue;
          assets.push({
            node,
            key,
            scope: assetScope(node, this.config),
            url: assetUrl(node, parsed),
            kind: node.getAttribute('type') === 'module' ? 'module' : 'classic-script',
          });
        }

        trace.stage('lifecycle:unmount');
        await this.unmountCurrent({
          navigationId: navigation.id,
          sourceUrl: G.location.href,
          destinationUrl: url.href,
          target: currentTarget,
          targetElement: currentTarget,
          signal: this.pageSignal,
          navigationSignal: navigation.controller.signal,
          reason: 'navigation',
          previousContext: this.currentPageContext,
        }, trace);
        this.assertCurrent(navigation.id);

        const pageController = new AbortController();
        this.pageAbortController = pageController;

        trace.stage('dom:commit');
        event('dom:before-replace', {
          navigationId: navigation.id,
          destinationUrl: url.href,
          target: meta.target,
        });

        syncDocumentState(parsed, meta);
        reconcileHeadMetadata(parsed, this.config, trace);
        replaceTarget(currentTarget, incomingTarget, meta.morph === true);
        navigation.committed = true;

        for (const selector of meta.regions) {
          const current = nodeFromSelector(D, selector);
          const incoming = nodeFromSelector(parsed.doc, selector);
          if (current && incoming) {
            normalizeDomUrls(incoming, parsed.baseUrl);
            replaceTarget(current, incoming, false);
          }
        }

        applyTitle(meta);

        event('dom:committed', {
          navigationId: navigation.id,
          destinationUrl: url.href,
          target: meta.target,
        });

        const mountContext = {
          navigationId: navigation.id,
          sourceUrl: trace.sourceUrl,
          destinationUrl: url.href,
          url: new URL(url.href),
          response,
          target: currentTarget,
          targetElement: currentTarget,
          document: D,
          window: G,
          signal: pageController.signal,
          navigationSignal: navigation.controller.signal,
          runtime: this,
          meta,
          manifest: parsed.manifest,
          trace,
        };
        this.currentPageContext = mountContext;

        trace.stage('scripts:execute');
        await executeScripts(assets, parsed, this.config, trace, navigation.id, navigation.controller.signal);
        this.assertCurrent(navigation.id);

        const modules = Array.from(new Set([
          ...meta.pageModules,
          ...asArray(currentTarget.dataset.rnPageModules),
          ...assets
            .map((asset) => asset.node.getAttribute?.(this.config.assets.pageModuleAttr))
            .filter(Boolean),
        ]));
        mountContext.modules = modules;

        trace.stage('lifecycle:mount');
        await this.mountModules(modules, mountContext, trace);
        this.assertCurrent(navigation.id);

        dispatchLegacyEvents(this.config, mountContext);
        await waitForCriticalImages(currentTarget, this.config, trace);
        this.assertCurrent(navigation.id);

        const incomingKeys = new Set(assets.map((asset) => asset.key));
        retireStaleAssets(incomingKeys, this.config, trace, false);

        return { parsed, meta, modules, response, mountContext };
      });
    }

    async navigate(urlValue, options = {}) {
      const url = normalizeUrl(urlValue);
      if (!url) throw new Error(`Invalid SDSPA URL: ${urlValue}`);
      if (this.config.navigation.sameOrigin !== false && !sameOrigin(url)) {
        return this.reload(url.href);
      }
      if (!pathAllowed(url, this.config)) return this.reload(url.href);

      const before = event('before', { url: url.href, options }, true);
      if (before.defaultPrevented) return null;

      const id = ++this.navigationSequence;
      this.currentNavigation?.controller?.abort();
      const controller = new AbortController();
      const navigation = {
        id,
        url: url.href,
        controller,
        committed: false,
        prepared: null,
      };
      this.currentNavigation = navigation;
      const trace = new NavigationTrace(this, id, G.location.href, url.href, options);
      const sourceScroll = captureScroll();
      this.scrollPositions.set(G.location.href, sourceScroll);

      let timeout;
      if (this.config.navigation.timeoutMs > 0) {
        timeout = setTimeout(
          () => controller.abort(new DOMException('Navigation timeout.', 'AbortError')),
          this.config.navigation.timeoutMs,
        );
      }

      try {
        trace.stage('navigation:start');
        event('start', { navigationId: id, url: url.href, options, trace });

        const prepared = await this.prepareDestination(url, options, navigation, trace);
        navigation.prepared = prepared;
        this.assertCurrent(id);
        await this.prepareAssets(prepared, navigation, trace);
        this.assertCurrent(id);
        const payload = await this.commitDestination(
          url,
          options,
          navigation,
          prepared,
          trace,
        );
        this.assertCurrent(id);

        trace.stage('history:scroll-focus');
        if (this.config.history.enabled !== false && !options.popstate) {
          const state = {
            ...(history.state || {}),
            rnSdspa: true,
            navigationId: id,
          };
          if (options.replace) history.replaceState(state, '', url.href);
          else history.pushState(state, '', url.href);
        }

        if (options.popstate && this.config.history.restoreOnPop !== false) {
          restoreScroll(this.scrollPositions.get(url.href) || { x: 0, y: 0 });
        } else if (!prepared.meta.preserveScroll && this.config.scroll.topOnNavigate !== false) {
          restoreScroll({ x: 0, y: 0 });
        }
        focusDestination(nodeFromSelector(D, prepared.meta.target), this.config);

        // `page:ready` is the deterministic completion boundary. It fires only
        // after styles, DOM, scripts, mount hooks, critical images, history,
        // scroll, and focus are complete.
        event('page:ready', payload.mountContext);

        trace.finish('success');
        event('success', {
          navigationId: id,
          url: url.href,
          response: prepared.response,
          payload,
          trace: trace.toJSON(),
        });
        return {
          response: prepared.response,
          payload,
          trace: trace.toJSON(),
        };
      } catch (error) {
        if (!navigation.committed) {
          rollbackPreparedAssets(navigation.prepared, trace);
        }

        if (error?.name === 'AbortError') {
          trace.finish('aborted', error);
          event('abort', { navigationId: id, url: url.href, error, trace: trace.toJSON() });
          return null;
        }

        trace.finish('failed', error);
        event('error', { navigationId: id, url: url.href, error, trace: trace.toJSON() });
        if (error?.fullReload || this.config.fallbackReload !== false) {
          return this.reload(url.href);
        }
        throw error;
      } finally {
        clearTimeout(timeout);
        if (this.currentNavigation?.id === id) this.currentNavigation = null;
        event('finish', {
          navigationId: id,
          url: url.href,
          trace: trace.toJSON(),
        });
      }
    }

    refresh(options = {}) {
      return this.navigate(G.location.href, {
        source: 'refresh',
        replace: true,
        ...options,
      });
    }

    reload(url) {
      G.location.assign(url);
      return null;
    }

    handleError(error, url) {
      console.error('[RawNode SDSPA]', error);
      if (this.config.fallbackReload !== false && url) this.reload(url);
    }
  }

  const previous = RawNode[RUNTIME_KEY] || RawNode.sdspa;
  if (previous?.__runtime && Number(previous.version || 0) >= RUNTIME_VERSION) {
    previous.configure?.(RawNode.sdspaConfig || {});
    previous.start?.();
    return;
  }

  try { previous?.stop?.(); } catch {}

  const initialConfig = readRuntimeConfig(D);
  if (initialConfig?.sdspa) {
    RawNode.sdspaConfig = deepMerge(RawNode.sdspaConfig || {}, initialConfig.sdspa);
  }
  if (initialConfig?.app) RawNode.app = deepMerge(RawNode.app || {}, initialConfig.app);

  const runtime = new RawNodeSdspaRuntime(RawNode.sdspaConfig || {});
  RawNode[RUNTIME_KEY] = runtime;
  RawNode.sdspa = runtime;
  RawNode.SdspaRuntime = RawNodeSdspaRuntime;

  runtime.registerPageModule = runtime.registerPageModule.bind(runtime);
  runtime.unregisterPageModule = runtime.unregisterPageModule.bind(runtime);
  runtime.registerInitializer = runtime.registerInitializer.bind(runtime);
  runtime.unregisterInitializer = runtime.unregisterInitializer.bind(runtime);

  const pendingInitializers = Array.isArray(RawNode.__pendingSdspaInitializers)
    ? RawNode.__pendingSdspaInitializers.splice(0)
    : [];
  for (const entry of pendingInitializers) {
    if (!Array.isArray(entry) || !entry[0]) continue;
    try { runtime.registerPageModule(entry[0], entry[1]); }
    catch (error) {
      console.error('[RawNode SDSPA] Pending initializer registration failed.', error);
    }
  }

  if (runtime.config.enabled !== false && runtime.config.client?.autoStart !== false) {
    if (D.readyState === 'loading') {
      D.addEventListener('DOMContentLoaded', () => runtime.start(), { once: true });
    } else {
      runtime.start();
    }
  }
})();
