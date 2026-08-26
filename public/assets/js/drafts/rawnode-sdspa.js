// resources/assets/js/rawnode-sdspa.js
// RawNode Enterprise SDSPA Browser Runtime
// Zero dependencies. Server-driven SPA navigation for RawNode Router.sdspa()/Router.app().
'use strict';

(() => {
  const G = typeof globalThis !== 'undefined' ? globalThis : window;
  const D = G.document;
  if (!D) return;

  const RawNode = G.RawNode = G.RawNode || {};
  if (RawNode.sdspa && RawNode.sdspa.__runtime === true) return;

  const DEFAULTS = Object.freeze({
    enabled: true,
    target: '#app',
    layoutTarget: '#rn-layout',
    morph: true,
    preserveScroll: true,
    titleStrategy: 'server',
    head: {
      enabled: true,
      attr: 'data-rn-head',
      manageAttr: 'data-rn-spa-head',
      allowInlineScripts: false,
    },
    navigation: {
      sameOrigin: true,
      interceptLinks: true,
      interceptForms: true,
      // Intercept GET forms by default. POST/PATCH/PUT/DELETE forms are
      // usually handled by page JS or normal browser submission and must opt in.
      interceptUnsafeForms: false,
      timeoutMs: 30000,
      allowedPrefixes: ['/'],
      deny: [],
    },
    history: {
      enabled: true,
      restoreOnPop: true,
    },
    scroll: {
      restore: true,
      topOnNavigate: true,
    },
    fetch: {
      credentials: 'same-origin',
      redirect: 'follow',
    },
    assets: {
      enabled: true,
      autoStyles: true,
      autoScripts: true,
      waitForStyles: false,
      failFast: false,
      reloadScripts: true,
      instantDomReady: true,
      manageAttr: 'data-rn-spa-asset',
      scriptManageAttr: 'data-rn-spa-script',
      styleAttr: 'data-rn-style',
      scriptAttr: 'data-rn-script',
      pageScriptAttr: 'data-rn-page-script',
      coreAttr: 'data-rn-core',
      ignoreAttr: 'data-rn-ignore-spa',
      ignoreScriptPatterns: [
        'rawnode-sdspa.js',
        'rawnode-vuexy-sdspa.js',
        'rawnode-reactive.js',
        'rawnode-live.js',
        '/js/live.js',
        '/live.js',
        'rawFetch.js',
        'sidebar-active.js',
        'vendor/libs/@algolia/',
        'reactive/isomorphic/client/boot.js',
        'vendor/libs/jquery/',
        'vendor/libs/popper/',
        'vendor/js/bootstrap.js',
        'vendor/libs/node-waves/',
        'vendor/libs/pickr/',
        'vendor/libs/perfect-scrollbar/',
        'vendor/libs/hammer/',
        'vendor/libs/i18n/',
        'vendor/js/menu.js',
        'vendor/js/helpers.js',
        'vendor/js/template-customizer.js',
        '/js/config.js',
        '/js/main.js'
      ],
      ignoreStylePatterns: [
        'fonts.googleapis.com',
        'fonts.gstatic.com',
        'vendor/fonts/',
        'vendor/libs/node-waves/',
        'vendor/libs/pickr/',
        'vendor/css/core.css',
        '/css/demo.css',
        'rawnode-sdspa-shell.css'
      ],
      replayEvents: ['rawnode:page:load', 'rawnode:sdspa:page:load'],
    },
    fallbackReload: true,
    debug: false,
  });

  const HEAD_TEMPLATE_IDS = ['__RAWPRESS_SPA_HEAD__', '__RAWNODE_SDSPA_HEAD__'];
  const REQUEST_HEADERS = Object.freeze({
    'X-RawNode-SDSPA': '1',
    'X-RawNode-SPA': '1',
    'X-RawPress-SPA': '1',
    'X-Requested-With': 'RawNodeSDSPA',
    'Accept': 'text/html, application/xhtml+xml',
  });

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function deepMerge(target, ...sources) {
    const out = Object.assign({}, target || {});
    for (const source of sources) {
      if (!isPlainObject(source)) continue;
      for (const [key, value] of Object.entries(source)) {
        out[key] = isPlainObject(value) && isPlainObject(out[key]) ? deepMerge(out[key], value) : value;
      }
    }
    return out;
  }

  function boolHeader(value, fallback) {
    if (value == null || value === '') return fallback;
    const s = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on', 'enabled'].includes(s)) return true;
    if (['0', 'false', 'no', 'off', 'disabled'].includes(s)) return false;
    return fallback;
  }

  function parseJsonHeader(value, fallback) {
    if (!value) return fallback;
    try { return JSON.parse(value); } catch { return fallback; }
  }

  function event(name, detail = {}) {
    const full = `rawnode:sdspa:${name}`;
    const ev = new CustomEvent(full, { detail, cancelable: name === 'before' });
    D.dispatchEvent(ev);
    return ev;
  }

  function now() {
    try { return performance.now(); } catch { return Date.now(); }
  }

  function normalizeUrl(value) {
    try { return new URL(value, G.location.href); } catch { return null; }
  }

  function sameOrigin(url) {
    return url && url.origin === G.location.origin;
  }

  function pathAllowed(url, config) {
    if (!url) return false;
    const path = url.pathname || '/';
    const deny = Array.isArray(config.navigation.deny) ? config.navigation.deny : [];
    for (const entry of deny) {
      if (entry && path.startsWith(String(entry))) return false;
    }
    const prefixes = Array.isArray(config.navigation.allowedPrefixes) && config.navigation.allowedPrefixes.length
      ? config.navigation.allowedPrefixes
      : ['/'];
    return prefixes.some((prefix) => path.startsWith(String(prefix || '/')));
  }

  function shouldIgnoreLink(a, evt, config) {
    if (!a || !a.href) return true;
    if (evt && (evt.defaultPrevented || evt.metaKey || evt.ctrlKey || evt.shiftKey || evt.altKey || evt.button !== 0)) return true;
    if (a.target && a.target !== '_self') return true;
    if (a.hasAttribute('download')) return true;
    if (a.hasAttribute('data-no-sdspa') || a.hasAttribute('data-rn-no-sdspa') || a.getAttribute('rel') === 'external') return true;
    const url = normalizeUrl(a.href);
    if (!url) return true;
    if (config.navigation.sameOrigin !== false && !sameOrigin(url)) return true;
    if (!['http:', 'https:'].includes(url.protocol)) return true;
    if (!pathAllowed(url, config)) return true;
    return false;
  }

  function findAnchor(target) {
    while (target && target !== D && target.nodeType === 1) {
      if (target.tagName === 'A') return target;
      target = target.parentNode;
    }
    return null;
  }

  function serializeForm(form) {
    const method = String(form.getAttribute('method') || 'GET').toUpperCase();
    const action = normalizeUrl(form.getAttribute('action') || G.location.href);
    if (!action) return null;
    const data = new FormData(form);

    if (method === 'GET') {
      const url = new URL(action.href);
      for (const [key, value] of data.entries()) url.searchParams.set(key, value);
      return { method: 'GET', url, body: null };
    }

    return { method, url: action, body: data };
  }

  function formHasAnyAttr(form, names = []) {
    if (!form) return false;
    return names.some((name) => name && form.hasAttribute && form.hasAttribute(name));
  }

  function formOptedOut(form) {
    return formHasAnyAttr(form, [
      'data-no-sdspa',
      'data-rn-no-sdspa',
      'data-rawnode-no-sdspa',
      'data-rn-ajax',
      'data-ajax',
    ]);
  }

  function formOptedIn(form) {
    return formHasAnyAttr(form, [
      'data-sdspa',
      'data-sdspa-form',
      'data-rn-sdspa',
      'data-rn-sdspa-form',
      'data-rawnode-sdspa',
    ]);
  }

  function formHasFileInput(form) {
    try {
      return !!form.querySelector('input[type="file"]');
    } catch {
      return false;
    }
  }

  function shouldIgnoreForm(form, evt, config) {
    if (!form) return true;

    // Important: submit interception runs in the bubble phase so page-level
    // handlers can call preventDefault() first. If a page owns the form, SDSPA
    // must not hijack it.
    if (evt && evt.defaultPrevented) return true;

    if (formOptedOut(form)) return true;

    const pack = serializeForm(form);
    if (!pack || !pack.url) return true;

    const method = String(pack.method || 'GET').toUpperCase();
    const safeMethod = method === 'GET' || method === 'HEAD';
    const explicitOptIn = formOptedIn(form);

    // Do not hijack data-changing forms unless they explicitly opt in to SDSPA.
    // This prevents POST forms like category/product/auth forms from being
    // converted into HTML SPA navigations before their page JS can submit JSON.
    if (!safeMethod && !explicitOptIn && config.navigation.interceptUnsafeForms !== true) return true;

    // File/multipart forms should be handled by page JS or the browser unless
    // explicitly opted in.
    if (!explicitOptIn && (form.enctype || '').toLowerCase().includes('multipart')) return true;
    if (!explicitOptIn && formHasFileInput(form)) return true;

    if (config.navigation.sameOrigin !== false && !sameOrigin(pack.url)) return true;
    if (!pathAllowed(pack.url, config)) return true;
    return false;
  }

  function extractHeadTemplate(doc) {
    for (const id of HEAD_TEMPLATE_IDS) {
      const tpl = doc.getElementById(id);
      if (tpl) return tpl.innerHTML || '';
    }
    const tpl = doc.querySelector('template[data-rn-sdspa-head]');
    return tpl ? (tpl.innerHTML || '') : '';
  }

  function parsePayload(html) {
    const parser = new DOMParser();
    const source = String(html || '');
    const doc = parser.parseFromString(source, 'text/html');
    const headHtml = extractHeadTemplate(doc);

    // The SDSPA response stores the destination <head> inside a template. A
    // template's content is not traversed by document.querySelector(), so keep
    // a real parsed head document for metadata, styles, titles, and skin state.
    const headDoc = parser.parseFromString(
      `<!doctype html><html><head>${headHtml || ''}</head><body></body></html>`,
      'text/html',
    );

    for (const id of HEAD_TEMPLATE_IDS) {
      const tpl = doc.getElementById(id);
      if (tpl) tpl.remove();
    }
    doc.querySelectorAll('template[data-rn-sdspa-head]').forEach((el) => el.remove());

    return {
      doc,
      headDoc,
      headHtml,
      bodyHtml: doc.body ? doc.body.innerHTML : source,
    };
  }

  function readIncomingRuntimeConfig(parsed) {
    const element = parsed?.doc?.getElementById?.('rn-runtime-config');
    if (!element) return null;

    try {
      const text = String(element.textContent || '').trim();
      return text ? JSON.parse(text) : null;
    } catch (error) {
      console.warn('[RawNode SDSPA] Ignoring invalid incoming runtime config.', error);
      return null;
    }
  }

  function replaceObjectContents(target, source) {
    if (!target || !isPlainObject(source)) return target;
    const merged = deepMerge(target, source);
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, merged);
    return target;
  }

  function syncRuntimeConfig(parsed, config) {
    const runtime = readIncomingRuntimeConfig(parsed);
    if (!runtime || !isPlainObject(runtime)) return null;

    if (isPlainObject(runtime.sdspa)) {
      replaceObjectContents(config, runtime.sdspa);
      RawNode.sdspaConfig = deepMerge(RawNode.sdspaConfig || {}, runtime.sdspa);
    }

    if (isPlainObject(runtime.app)) {
      RawNode.app = deepMerge(RawNode.app || {}, runtime.app);
    }

    if (isPlainObject(runtime.live)) {
      RawNode.live = deepMerge(RawNode.live || {}, runtime.live);
    }

    try {
      D.dispatchEvent(new CustomEvent('rawnode:sdspa:config', {
        detail: { runtimeConfig: runtime, sdspa: config },
      }));
    } catch {}

    return runtime;
  }

  function currentLayoutKey(config) {
    return String(
      D.documentElement?.getAttribute?.('data-rn-layout-key')
      || nodeFromSelector(D, config?.layoutTarget || '#rn-layout')?.getAttribute?.('data-rn-layout')
      || D.querySelector?.('[data-rn-layout]')?.getAttribute?.('data-rn-layout')
      || '',
    ).trim();
  }

  function incomingLayoutKey(parsed, response, config) {
    return String(
      response?.headers?.get?.('X-RawNode-SDSPA-Layout-Key')
      || parsed?.headDoc?.querySelector?.('meta[name="rawnode-layout-key"]')?.getAttribute?.('content')
      || parsed?.doc?.documentElement?.getAttribute?.('data-rn-layout-key')
      || parsed?.doc?.querySelector?.('[data-rn-layout]')?.getAttribute?.('data-rn-layout')
      || response?.headers?.get?.('X-RawNode-SDSPA-Layout')
      || '',
    ).trim();
  }

  function nodeFromSelector(doc, selector) {
    if (!selector) return null;
    try { return doc.querySelector(selector); } catch { return null; }
  }

  function replaceContent(current, incoming, useMorph) {
    if (!current || !incoming) return false;

    const morphers = [
      G.rawnodelivedom && G.rawnodelivedom.morph,
      G.RawNode && G.RawNode.morph,
      G.RawNode && G.RawNode.dom && G.RawNode.dom.morph,
    ].filter((fn) => typeof fn === 'function');

    if (useMorph && morphers.length) {
      try {
        morphers[0](current, incoming);
        return true;
      } catch {}
    }

    current.innerHTML = incoming.innerHTML;
    return true;
  }


  function assetConfig(config) {
    return isPlainObject(config.assets) ? config.assets : {};
  }

  function attrName(value, fallback) {
    const s = String(value || '').trim();
    return s || fallback;
  }

  function normalizeAssetUrl(value) {
    if (!value) return '';
    try {
      const url = new URL(value, G.location.href);
      url.hash = '';
      return url.href;
    } catch {
      return String(value || '');
    }
  }

  function matchesPattern(value, patterns = []) {
    const text = String(value || '').toLowerCase();
    if (!text) return false;
    for (const pattern of Array.isArray(patterns) ? patterns : []) {
      if (pattern == null || pattern === '') continue;
      if (pattern instanceof RegExp && pattern.test(text)) return true;
      const s = String(pattern).toLowerCase();
      if (s && text.includes(s)) return true;
    }
    return false;
  }

  function nodeHasAny(node, names = []) {
    if (!node) return false;
    for (const name of names) {
      if (name && node.hasAttribute && node.hasAttribute(name)) return true;
    }
    return false;
  }

  function scriptTypeRunnable(node) {
    const type = String(node?.getAttribute?.('type') || '').trim().toLowerCase();
    if (!type) return true;
    return ['text/javascript', 'application/javascript', 'module'].includes(type);
  }

  function isStylesheet(node) {
    if (!node || node.tagName !== 'LINK') return false;
    const rel = String(node.getAttribute('rel') || '').toLowerCase().split(/\s+/);
    return rel.includes('stylesheet') && !!node.getAttribute('href');
  }

  function isIgnoredStyle(node, config) {
    const ac = assetConfig(config);
    const href = normalizeAssetUrl(node?.getAttribute?.('href') || '');
    if (!href) return true;
    if (nodeHasAny(node, [ac.coreAttr || 'data-rn-core', ac.ignoreAttr || 'data-rn-ignore-spa', 'data-no-sdspa', 'data-rn-no-sdspa'])) return true;
    return matchesPattern(href, ac.ignoreStylePatterns);
  }

  function isExplicitPageScript(node, config) {
    const ac = assetConfig(config);
    return nodeHasAny(node, [
      ac.scriptAttr || 'data-rn-script',
      ac.pageScriptAttr || 'data-rn-page-script',
      config.head?.attr || 'data-rn-head',
      config.head?.manageAttr || 'data-rn-spa-head',
    ]);
  }

  function isIgnoredScript(node, config) {
    const ac = assetConfig(config);
    if (!node || node.tagName !== 'SCRIPT') return true;
    if (nodeHasAny(node, [ac.coreAttr || 'data-rn-core', ac.ignoreAttr || 'data-rn-ignore-spa', 'data-no-sdspa', 'data-rn-no-sdspa'])) return true;
    const src = normalizeAssetUrl(node.getAttribute('src') || '');
    if (!src) return true;
    if (isExplicitPageScript(node, config)) return false;
    if (!scriptTypeRunnable(node)) return true;
    return matchesPattern(src, ac.ignoreScriptPatterns);
  }

  function isPageStyle(node, config) {
    if (!isStylesheet(node)) return false;
    if (nodeHasAny(node, [config.head?.attr || 'data-rn-head', config.head?.manageAttr || 'data-rn-spa-head', assetConfig(config).styleAttr || 'data-rn-style'])) return true;
    return assetConfig(config).autoStyles !== false && !isIgnoredStyle(node, config);
  }

  function isPageScript(node, config) {
    if (!node || node.tagName !== 'SCRIPT') return false;
    if (!node.getAttribute('src')) return false;
    if (!scriptTypeRunnable(node)) return false;
    if (isExplicitPageScript(node, config)) return true;
    return assetConfig(config).autoScripts !== false && !isIgnoredScript(node, config);
  }

  function assetKey(node) {
    if (!node) return '';
    if (node.tagName === 'SCRIPT') return `script:${normalizeAssetUrl(node.getAttribute('src') || '')}`;
    if (node.tagName === 'LINK') return `style:${normalizeAssetUrl(node.getAttribute('href') || '')}`;
    const name = String(node.tagName || '').toLowerCase();
    const key = node.getAttribute?.('name') || node.getAttribute?.('property') || node.getAttribute?.('rel') || node.textContent || '';
    return `${name}:${String(key).trim()}`;
  }

  function documentContextValue(parsed, name) {
    const fromRoot = parsed?.doc?.documentElement?.getAttribute?.(name);
    if (fromRoot !== null && fromRoot !== undefined && String(fromRoot).trim()) {
      return String(fromRoot).trim();
    }

    // Reduced SDSPA payloads keep the destination head inside a template. Read
    // metadata from parsed.headDoc rather than from the outer response document.
    if (name === 'data-rn-docs-skin') {
      const fromHead = parsed?.headDoc
        ?.querySelector?.('meta[name="rawnode-docs-skin"]')
        ?.getAttribute?.('content');
      if (fromHead && String(fromHead).trim()) return String(fromHead).trim();

      const fromContent = parsed?.doc
        ?.querySelector?.('[data-rn-docs-skin]')
        ?.getAttribute?.('data-rn-docs-skin');
      if (fromContent && String(fromContent).trim()) return String(fromContent).trim();
    }

    if (name === 'data-rn-layout-key') {
      const fromHead = parsed?.headDoc
        ?.querySelector?.('meta[name="rawnode-layout-key"]')
        ?.getAttribute?.('content');
      if (fromHead && String(fromHead).trim()) return String(fromHead).trim();

      const fromLayout = parsed?.doc
        ?.querySelector?.('[data-rn-layout]')
        ?.getAttribute?.('data-rn-layout');
      if (fromLayout && String(fromLayout).trim()) return String(fromLayout).trim();
    }

    return null;
  }

  function syncDocumentContext(parsed) {
    const root = D.documentElement;
    const incoming = parsed?.doc?.documentElement;
    if (!root || !incoming) return;

    for (const name of [
      'lang',
      'dir',
      'data-skin',
      'data-rn-docs-skin',
      'data-assets-path',
      'data-template',
      'data-style',
      'data-rn-layout-key',
    ]) {
      const value = documentContextValue(parsed, name);
      if (value !== null) root.setAttribute(name, value);
    }
  }

  function uniqueNodes(nodes) {
    const out = [];
    const seen = new Set();
    for (const node of nodes || []) {
      const key = assetKey(node);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(node);
    }
    return out;
  }

  function findHeadStyleEquivalent(node) {
    const href = normalizeAssetUrl(node?.getAttribute?.('href') || '');
    if (!href) return null;
    return Array.from(D.head.querySelectorAll('link[rel~="stylesheet"][href]'))
      .find((existing) => normalizeAssetUrl(existing.getAttribute('href') || '') === href)
      || null;
  }

  function headHasStyleEquivalent(node) {
    return !!findHeadStyleEquivalent(node);
  }

  function waitForStylesheet(link, timeoutMs = 5000) {
    if (!link) return Promise.resolve({ skipped: true });
    try {
      if (link.sheet) {
        return Promise.resolve({ loaded: true, existing: true, href: link.href || '' });
      }
    } catch {}

    return new Promise((resolve) => {
      let settled = false;
      const done = (state) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ ...state, existing: true, href: link.href || '' });
      };
      const onLoad = () => done({ loaded: true });
      const onError = () => done({ error: true });
      const timer = G.setTimeout(() => done({ timeout: true }), timeoutMs);
      const cleanup = () => {
        G.clearTimeout(timer);
        link.removeEventListener?.('load', onLoad);
        link.removeEventListener?.('error', onError);
      };
      link.addEventListener?.('load', onLoad, { once: true });
      link.addEventListener?.('error', onError, { once: true });
    });
  }

  function removeManagedPageAssets(config) {
    const ac = assetConfig(config);
    const manageAttr = attrName(ac.manageAttr, 'data-rn-spa-asset');
    const scriptManageAttr = attrName(ac.scriptManageAttr, 'data-rn-spa-script');
    D.head.querySelectorAll(`[${manageAttr}], [${config.head?.manageAttr || 'data-rn-spa-head'}]`).forEach((node) => {
      try { node.remove(); } catch {}
    });
    D.body?.querySelectorAll?.(`script[${scriptManageAttr}]`)?.forEach((node) => {
      try { node.remove(); } catch {}
    });
  }

  function markInitialPageAssets(config) {
    if (assetConfig(config).enabled === false) return;
    const ac = assetConfig(config);
    const manageAttr = attrName(ac.manageAttr, 'data-rn-spa-asset');
    const scriptManageAttr = attrName(ac.scriptManageAttr, 'data-rn-spa-script');
    D.head.querySelectorAll('link[rel~="stylesheet"][href]').forEach((node) => {
      if (isPageStyle(node, config)) node.setAttribute(manageAttr, 'initial');
    });
    D.body?.querySelectorAll?.('script[src]')?.forEach((node) => {
      if (isPageScript(node, config)) node.setAttribute(scriptManageAttr, 'initial');
    });
  }

  function collectHeadNodes(parsed, config) {
    const nodes = [];
    const headDoc = parsed?.headDoc || null;
    if (headDoc?.head) {
      const attr = config.head?.attr || 'data-rn-head';
      const manageAttr = config.head?.manageAttr || 'data-rn-spa-head';
      nodes.push(...Array.from(headDoc.head.querySelectorAll(`[${attr}], [${manageAttr}]`)));
    }
    if (assetConfig(config).autoStyles !== false && parsed.doc?.head) {
      nodes.push(...Array.from(parsed.doc.head.querySelectorAll('link[rel~="stylesheet"][href]')).filter((node) => isPageStyle(node, config)));
    }
    if (assetConfig(config).autoScripts !== false && parsed.doc?.head) {
      nodes.push(...Array.from(parsed.doc.head.querySelectorAll('script[src]')).filter((node) => isPageScript(node, config)));
    }
    return uniqueNodes(nodes);
  }

  function collectBodyScripts(parsed, config) {
    if (assetConfig(config).autoScripts === false || !parsed.doc?.body) return [];
    return uniqueNodes(Array.from(parsed.doc.body.querySelectorAll('script[src]')).filter((node) => isPageScript(node, config)));
  }

  function copyAttributes(from, to) {
    for (const attr of Array.from(from.attributes || [])) {
      if (!attr || !attr.name) continue;
      if (/^on/i.test(attr.name)) continue;
      to.setAttribute(attr.name, attr.value);
    }
  }

  function appendStyle(node, config) {
    const equivalent = findHeadStyleEquivalent(node);
    if (equivalent) return waitForStylesheet(equivalent);
    const ac = assetConfig(config);
    const manageAttr = attrName(ac.manageAttr, 'data-rn-spa-asset');
    const clone = D.createElement('link');
    copyAttributes(node, clone);
    clone.setAttribute(manageAttr, '1');
    const href = clone.getAttribute('href') || '';
    const promise = new Promise((resolve) => {
      clone.onload = () => resolve({ loaded: true, href });
      clone.onerror = () => resolve({ error: true, href });
      G.setTimeout(() => resolve({ timeout: true, href }), 5000);
    });
    D.head.appendChild(clone);
    return promise;
  }

  async function withInstantDomReady(config, fn) {
    if (assetConfig(config).instantDomReady === false || D.readyState === 'loading') return await fn();
    const original = D.addEventListener;
    D.addEventListener = function patchedAddEventListener(type, listener, options) {
      if (String(type) === 'DOMContentLoaded' && typeof listener === 'function') {
        Promise.resolve().then(() => {
          try { listener.call(D, new Event('DOMContentLoaded')); } catch (error) { setTimeout(() => { throw error; }, 0); }
        });
        return undefined;
      }
      return original.call(this, type, listener, options);
    };
    try { return await fn(); }
    finally { D.addEventListener = original; }
  }

  function appendScript(node, config) {
    const src = node.getAttribute('src') || '';
    if (!src) return Promise.resolve({ skipped: true, src });
    const ac = assetConfig(config);
    const scriptManageAttr = attrName(ac.scriptManageAttr, 'data-rn-spa-script');

    return withInstantDomReady(config, () => new Promise((resolve, reject) => {
      const script = D.createElement('script');
      copyAttributes(node, script);
      script.setAttribute(scriptManageAttr, '1');
      if (!script.getAttribute('type') && node.getAttribute('type')) script.setAttribute('type', node.getAttribute('type'));
      if (script.getAttribute('type') !== 'module') script.async = false;
      script.onload = () => resolve({ loaded: true, src });
      script.onerror = () => {
        const error = new Error(`Failed to load SDSPA page script: ${src}`);
        error.src = src;
        if (ac.failFast === true) reject(error);
        else resolve({ error: true, src });
      };
      (D.body || D.head || D.documentElement).appendChild(script);
    }));
  }

  async function loadScriptsSequential(nodes, config) {
    const loaded = [];
    for (const node of uniqueNodes(nodes || [])) {
      const result = await appendScript(node, config);
      loaded.push(result);
    }
    return loaded;
  }

  function hydrateMedia(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('img').forEach((img) => {
      const dataSrc = img.getAttribute('data-src') || img.dataset?.src;
      const dataSrcset = img.getAttribute('data-srcset') || img.dataset?.srcset;
      if (!img.getAttribute('src') && dataSrc) img.setAttribute('src', dataSrc);
      if (!img.getAttribute('srcset') && dataSrcset) img.setAttribute('srcset', dataSrcset);
      if (!img.getAttribute('loading')) img.setAttribute('loading', 'lazy');
      if (!img.getAttribute('decoding')) img.setAttribute('decoding', 'async');
      try { img.decode?.().catch?.(() => {}); } catch {}
    });
    root.querySelectorAll('source').forEach((source) => {
      const dataSrcset = source.getAttribute('data-srcset') || source.dataset?.srcset;
      if (!source.getAttribute('srcset') && dataSrcset) source.setAttribute('srcset', dataSrcset);
    });
  }

  function dispatchReplayEvents(config, detail) {
    const events = Array.isArray(assetConfig(config).replayEvents) ? assetConfig(config).replayEvents : [];
    for (const name of events) {
      try { D.dispatchEvent(new CustomEvent(String(name), { detail })); } catch {}
    }
  }

  async function reconcileHead(parsed, config) {
    if (!config.head || config.head.enabled === false) {
      return { styles: [], scripts: [] };
    }

    const manageAttr = attrName(
      config.head.manageAttr,
      'data-rn-spa-head',
    );
    const ac = assetConfig(config);
    const pageManageAttr = attrName(
      ac.manageAttr,
      'data-rn-spa-asset',
    );
    const allowInlineScripts = config.head.allowInlineScripts === true;
    const incoming = collectHeadNodes(parsed, config);
    const incomingKeys = new Set(incoming.map(assetKey).filter(Boolean));
    const styles = [];
    const scripts = [];

    // Keep the current document fully styled while the destination styles load.
    // Stale managed assets are removed only after replacements are ready.
    const previousManaged = Array.from(
      D.head.querySelectorAll(`[${manageAttr}], [${pageManageAttr}]`),
    );

    for (const node of incoming) {
      if (node.tagName === 'SCRIPT') {
        const src = node.getAttribute('src');
        if (!src && !allowInlineScripts) continue;
        if (src) scripts.push(node);
        continue;
      }

      if (isStylesheet(node)) {
        styles.push(appendStyle(node, config));
        continue;
      }

      const key = assetKey(node);
      const existing = previousManaged.find((candidate) => assetKey(candidate) === key);
      if (existing && key) {
        copyAttributes(node, existing);
        existing.setAttribute(manageAttr, '1');
        continue;
      }

      const clone = D.importNode(node, true);
      clone.setAttribute(manageAttr, '1');
      D.head.appendChild(clone);
    }

    if (ac.waitForStyles === true) {
      await Promise.allSettled(styles);
    }

    for (const node of previousManaged) {
      const key = assetKey(node);
      if (key && incomingKeys.has(key)) continue;
      try { node.remove(); } catch {}
    }

    return { styles, scripts };
  }

  function applyTitle(response, parsed, config) {
    const strategy = response.headers.get('X-RawNode-SDSPA-Title-Strategy') || config.titleStrategy || 'server';
    if (strategy === 'client') return;
    const headerTitle = response.headers.get('X-RawNode-SDSPA-Title');
    if (headerTitle) {
      D.title = headerTitle;
      return;
    }
    const title = parsed?.headDoc?.querySelector?.('title') || parsed?.doc?.querySelector?.('title');
    if (title && title.textContent) D.title = title.textContent;
  }

  function updateRegions(parsed, response, config) {
    const raw = response.headers.get('X-RawNode-SDSPA-Regions');
    const regions = parseJsonHeader(raw, []);
    if (!Array.isArray(regions) || !regions.length) return;
    for (const selector of regions) {
      const current = nodeFromSelector(D, selector);
      const incoming = nodeFromSelector(parsed.doc, selector);
      if (current && incoming) replaceContent(current, incoming, false);
    }
  }

  function getTargetSelector(response, config) {
    return response.headers.get('X-RawNode-SDSPA-Target') || config.target || '#app';
  }

  function getLayoutSelector(response, config) {
    return response.headers.get('X-RawNode-SDSPA-Layout-Target') || config.layoutTarget || '#rn-layout';
  }

  async function applyPayload(html, response, config) {
    const parsed = parsePayload(html);

    // The persistent browser runtime may have been booted by another shell
    // (for example the public landing page). Merge the destination page's
    // runtime config before resolving targets and assets.
    const beforeLayoutKey = currentLayoutKey(config);
    syncRuntimeConfig(parsed, config);
    const afterLayoutKey = incomingLayoutKey(parsed, response, config);

    // Crossing independently structured layouts is safer as a full navigation.
    // Within the same docs layout, SDSPA remains fully enabled.
    if (beforeLayoutKey && afterLayoutKey && beforeLayoutKey !== afterLayoutKey) {
      const error = new Error(
        `SDSPA layout changed from '${beforeLayoutKey}' to '${afterLayoutKey}'.`,
      );
      error.code = 'SDSPA_LAYOUT_MISMATCH';
      error.fullReload = true;
      throw error;
    }

    syncDocumentContext(parsed);
    const targetSelector = getTargetSelector(response, config);
    const currentTarget = nodeFromSelector(D, targetSelector);
    let incomingTarget = nodeFromSelector(parsed.doc, targetSelector);

    const layoutSelector = getLayoutSelector(response, config);
    const currentLayout = nodeFromSelector(D, layoutSelector);
    const incomingLayout = nodeFromSelector(parsed.doc, layoutSelector);
    const layoutHeader = response.headers.get('X-RawNode-SDSPA-Layout');

    const headPlan = assetConfig(config).enabled === false
      ? { styles: [], scripts: [] }
      : await reconcileHead(parsed, config);
    const bodyScripts = assetConfig(config).enabled === false ? [] : collectBodyScripts(parsed, config);
    const bodyScriptManageAttr = attrName(
      assetConfig(config).scriptManageAttr,
      'data-rn-spa-script',
    );
    const previousBodyScripts = assetConfig(config).enabled === false
      ? []
      : Array.from(D.body?.querySelectorAll?.(`script[${bodyScriptManageAttr}]`) || []);

    if (currentLayout && incomingLayout && layoutHeader && currentLayout.getAttribute('data-rn-layout') !== incomingLayout.getAttribute('data-rn-layout')) {
      replaceContent(currentLayout, incomingLayout, false);
      incomingTarget = nodeFromSelector(parsed.doc, targetSelector) || incomingTarget;
    }

    if (!currentTarget) throw new Error(`SDSPA target not found: ${targetSelector}`);
    if (!incomingTarget) {
      const wrapper = D.createElement('div');
      wrapper.innerHTML = parsed.bodyHtml;
      incomingTarget = wrapper;
    }

    incomingTarget.querySelectorAll?.('script')?.forEach((node) => {
      try { node.remove(); } catch {}
    });

    const beforeDetail = { response, target: targetSelector, parsed };
    event('dom:before-replace', beforeDetail);

    const morph = boolHeader(response.headers.get('X-RawNode-SDSPA-Morph'), config.morph !== false);
    replaceContent(currentTarget, incomingTarget, morph);
    hydrateMedia(currentTarget);
    updateRegions(parsed, response, config);
    applyTitle(response, parsed, config);

    const scripts = await loadScriptsSequential([...(headPlan.scripts || []), ...bodyScripts], config);

    // New scripts are now available; retire the prior page's managed script
    // elements without creating an unstyled/unscripted gap during navigation.
    for (const node of previousBodyScripts) {
      try { node.remove(); } catch {}
    }

    const detail = {
      response,
      target: targetSelector,
      scripts,
      styles: headPlan.styles || [],
      runtimeConfig: readIncomingRuntimeConfig(parsed),
    };
    event('assets:loaded', detail);
    dispatchReplayEvents(config, detail);

    // Explicitly request documentation rehydration as a final safety net. The
    // docs runtime also listens to lifecycle events and MutationObserver.
    try {
      G.requestAnimationFrame(() => G.__rawnodeDocs?.refresh?.());
    } catch {}

    return { parsed, scripts, styles: headPlan.styles || [] };
  }

  function captureScroll() {
    return { x: G.scrollX || 0, y: G.scrollY || 0 };
  }

  function restoreScroll(pos) {
    try { G.scrollTo(pos.x || 0, pos.y || 0); } catch {}
  }

  function timeoutSignal(ms) {
    if (!ms || ms <= 0) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error('SDSPA navigation timeout')), ms);
    return { signal: ctrl.signal, cancel: () => clearTimeout(timer), controller: ctrl };
  }

  class RawNodeSdspaRuntime {
    constructor(options = {}) {
      this.__runtime = true;
      this.config = deepMerge(DEFAULTS, RawNode.sdspaConfig || {}, options || {});
      this.current = null;
      this.started = false;
      this.scrollPositions = new Map();
      this.onClick = this.onClick.bind(this);
      this.onSubmit = this.onSubmit.bind(this);
      this.onPopState = this.onPopState.bind(this);
    }

    configure(options = {}) {
      this.config = deepMerge(this.config, options || {});
      return this;
    }

    start() {
      if (this.started || this.config.enabled === false) return this;
      if (this.config.navigation.interceptLinks !== false) D.addEventListener('click', this.onClick, true);
      // Submit must be listened to in the bubble phase. Page scripts need the
      // first chance to preventDefault() for JSON/Ajax forms.
      if (this.config.navigation.interceptForms !== false) D.addEventListener('submit', this.onSubmit, false);
      if (this.config.history.enabled !== false) G.addEventListener('popstate', this.onPopState);
      try { history.replaceState({ ...(history.state || {}), rnSdspa: true }, '', G.location.href); } catch {}
      markInitialPageAssets(this.config);
      this.started = true;
      event('ready', { runtime: this });
      return this;
    }

    stop() {
      if (!this.started) return this;
      D.removeEventListener('click', this.onClick, true);
      D.removeEventListener('submit', this.onSubmit, false);
      G.removeEventListener('popstate', this.onPopState);
      this.started = false;
      return this;
    }

    onClick(evt) {
      const a = findAnchor(evt.target);
      if (shouldIgnoreLink(a, evt, this.config)) return;
      evt.preventDefault();
      this.navigate(a.href, { source: 'link' }).catch((error) => this.handleError(error, a.href));
    }

    onSubmit(evt) {
      const form = evt.target;
      if (shouldIgnoreForm(form, evt, this.config)) return;
      const pack = serializeForm(form);
      if (!pack) return;
      evt.preventDefault();
      this.navigate(pack.url.href, { source: 'form', method: pack.method, body: pack.body }).catch((error) => this.handleError(error, pack.url.href));
    }

    onPopState() {
      this.navigate(G.location.href, { source: 'popstate', replace: true, popstate: true }).catch((error) => this.handleError(error, G.location.href));
    }

    async refresh(options = {}) {
      return this.navigate(G.location.href, { replace: true, source: 'refresh', ...options });
    }

    async navigate(urlValue, options = {}) {
      const url = normalizeUrl(urlValue);
      if (!url) throw new Error(`Invalid SDSPA URL: ${urlValue}`);
      if (this.config.navigation.sameOrigin !== false && !sameOrigin(url)) return this.reload(url.href);
      if (!pathAllowed(url, this.config)) return this.reload(url.href);

      const before = event('before', { url: url.href, options });
      if (before.defaultPrevented) return null;

      if (this.current && this.current.controller) {
        try { this.current.controller.abort(); } catch {}
      }

      const started = now();
      const timeout = timeoutSignal(Number(this.config.navigation.timeoutMs || 0));
      const controller = timeout ? timeout.controller : new AbortController();
      this.current = { controller, url: url.href, started };

      const previousScroll = captureScroll();
      this.scrollPositions.set(G.location.href, previousScroll);

      const requestUrl = new URL(url.href);
      if (!requestUrl.searchParams.has('__rawnode_sdspa')) requestUrl.searchParams.set('__rawnode_sdspa', '1');

      const method = String(options.method || 'GET').toUpperCase();
      const headers = { ...REQUEST_HEADERS, ...(options.headers || {}) };
      const init = {
        method,
        headers,
        credentials: this.config.fetch.credentials || 'same-origin',
        redirect: this.config.fetch.redirect || 'follow',
        signal: controller.signal,
      };
      if (options.body && method !== 'GET' && method !== 'HEAD') init.body = options.body;

      try {
        event('start', { url: url.href, method });
        if (assetConfig(this.config).enabled !== false) {
          // Announce the transition, but keep current styles alive until the
          // destination head has been reconciled and its styles have loaded.
          event('assets:dispose', { url: url.href, previousUrl: G.location.href });
        }
        const response = await fetch(requestUrl.href, init);
        if (!response.ok) {
          const error = new Error(`SDSPA navigation failed with HTTP ${response.status}`);
          error.response = response;
          throw error;
        }

        const text = await response.text();
        const payload = await applyPayload(text, response, this.config);

        if (this.config.history.enabled !== false && !options.popstate) {
          const state = { ...(history.state || {}), rnSdspa: true, scroll: previousScroll };
          if (options.replace) history.replaceState(state, '', url.href);
          else history.pushState(state, '', url.href);
        }

        const preserve = boolHeader(response.headers.get('X-RawNode-SDSPA-Preserve-Scroll'), this.config.preserveScroll !== false);
        if (options.popstate && this.config.history.restoreOnPop !== false) {
          restoreScroll(this.scrollPositions.get(url.href) || { x: 0, y: 0 });
        } else if (!preserve && this.config.scroll.topOnNavigate !== false) {
          restoreScroll({ x: 0, y: 0 });
        }

        const durationMs = now() - started;
        event('success', { url: url.href, response, durationMs, payload });
        return { response, durationMs, payload };
      } catch (error) {
        if (error && error.name === 'AbortError') {
          event('abort', { url: url.href, error });
          return null;
        }
        event('error', { url: url.href, error });
        if (this.config.fallbackReload !== false) return this.reload(url.href);
        throw error;
      } finally {
        if (timeout) timeout.cancel();
        if (this.current && this.current.url === url.href) this.current = null;
        event('finish', { url: url.href, durationMs: now() - started });
      }
    }

    reload(url) {
      G.location.assign(url);
      return null;
    }

    handleError(error, url) {
      if (this.config.debug) console.error('[RawNode SDSPA]', error);
      if (this.config.fallbackReload !== false && url) G.location.assign(url);
    }
  }

  const runtime = new RawNodeSdspaRuntime(RawNode.sdspaConfig || {});
  RawNode.sdspa = runtime;
  RawNode.SdspaRuntime = RawNodeSdspaRuntime;

  if (runtime.config.enabled !== false && runtime.config.client?.autoStart !== false) {
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', () => runtime.start(), { once: true });
    else runtime.start();
  }
})();