'use strict';

// src/view/fs/loader.js
import { readFile, watch } from 'node:fs/promises';
//import { join, isAbsolute, extname } from 'node:path';
import { extname, isAbsolute, resolve, sep } from 'node:path';

import { compileWithMeta, COMPILER_VERSION } from '../compiler/index.js';
import { DIRECTIVES_VERSION } from '../compiler/directives.js';
import { RawNodeCache } from '../../cache/index.js';



// ------------------------------------------------------------
// Component Index (rootDir → Map(componentName → absPath))
// ------------------------------------------------------------
const __RN_COMPONENT_INDEX = new Map();

async function __rn_buildComponentIndex(rootDir) {
  const root = __resolvedRoot(rootDir);
  const compDir = resolve(root, 'components');

  const index = new Map();

  try {
    const { readdir } = await import('node:fs/promises');

    async function walk(dir, prefix = 'components') {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const ent of entries) {
        const abs = resolve(dir, ent.name);
        if (ent.isDirectory()) {
          await walk(abs, `${prefix}.${ent.name}`);
        } else if (ent.isFile() && ent.name.endsWith('.rnv')) {
          const base = ent.name.slice(0, -4);
          const key = `${prefix}.${base}`;
          index.set(key, abs);
        }
      }
    }

    await walk(compDir);

  } catch {
    // components directory may not exist
  }

  __RN_COMPONENT_INDEX.set(rootDir, index);
  return index;
}


const templateCache = new RawNodeCache({
  maxItems: 500,
  stdTTL: 0,
  useBuffer: false
});


const __RN_VIEW_CACHE_REGISTRY = new Set();

export function registerViewCache(cache) {
  if (!cache || typeof cache !== 'object') return () => {};

  __RN_VIEW_CACHE_REGISTRY.add(cache);
  return () => __RN_VIEW_CACHE_REGISTRY.delete(cache);
}

function __rn_deleteCacheKey(cache, key) {
  const store = cache?.store;
  if (!store) return false;
  if (typeof store.delete === 'function') {
    const ok = store.delete(key);
    __rn_forgetArtifactDeps(key);
    return ok;
  }
  return false;
}

function __rn_invalidateCacheByDependency(cache, fullPath) {
  const dependents = __RN_VIEW_DEPENDENTS.get(fullPath);
  if (!dependents || !dependents.size) return 0;

  let removed = 0;
  for (const key of Array.from(dependents)) {
    if (__rn_deleteCacheKey(cache, key)) removed++;
  }

  return removed;
}

function __rn_invalidateCacheByFile(cache, fullPath) {
  const store = cache?.store;
  if (!store) return 0;

  if (typeof store.delete === 'function' && typeof store.keys === 'function') {
    const prefix = `${fullPath}|`;
    let removed = 0;

    for (const key of store.keys()) {
      if (key === fullPath || (typeof key === 'string' && key.startsWith(prefix))) {
        store.delete(key);
        __rn_forgetArtifactDeps(key);
        removed++;
      }
    }

    removed += __rn_invalidateCacheByDependency(cache, fullPath);
    return removed;
  }

  if (typeof store.clear === 'function') {
    store.clear();
    return -1;
  }

  return 0;
}

registerViewCache(templateCache);

export function getViewTemplateCache() {
  return templateCache;
}

export async function clearViewCaches(options = null) {
  let removed = 0;
  const viewName = options?.viewName;
  const filePath = options?.filePath;

  for (const cache of __RN_VIEW_CACHE_REGISTRY) {
    if (filePath) {
      const result = __rn_invalidateCacheByFile(cache, filePath);
      removed += result === -1 ? 0 : result;
      continue;
    }

    if (viewName && cache?.store && typeof cache.store.keys === 'function' && typeof cache.store.delete === 'function') {
      for (const key of cache.store.keys()) {
        if (String(key).includes(String(viewName))) {
          cache.store.delete(key);
          __rn_forgetArtifactDeps(key);
          removed++;
        }
      }
      continue;
    }

    if (cache?.store && typeof cache.store.clear === 'function') {
      cache.store.clear();
      removed = -1;
    } else if (typeof cache?.clear === 'function') {
      await cache.clear();
      removed = -1;
    }
  }

  if (!options) {
    __RN_COMPONENT_RESOLVE_CACHE.clear();
    __RN_COMPONENT_INDEX.clear();
    __RN_VIEW_ARTIFACT_DEPS.clear();
    __RN_VIEW_DEPENDENTS.clear();
  }

  return removed;
}


const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
const SyncFunction = Function;

// Cache resolved roots to avoid repeated resolve() cost
const __RN_VIEW_ROOT_CACHE = new Map();
// const DEFAULT_EXT = '.rnv';

const DEFAULT_EXT = '.rnv';
const KNOWN_EXTS = new Set([DEFAULT_EXT]);



/**
 * Dot-notation view names:
 *  - "layouts.app"      -> "layouts/app.rnv"
 *  - "layouts/app"      -> "layouts/app.rnv"
 *  - "emails.reset.rnv" -> "emails/reset.rnv"
 *
 * If an absolute path is passed (Express adapter does this), it is preserved.
 */

export function normalizeViewName(viewName) {
  let n = String(viewName ?? '').trim();
  if (!n) return '';

  // Normalize Windows separators for non-absolute names
  n = n.replace(/\\/g, '/');

  // IMPORTANT:
  // Only treat a suffix as an "extension" if it’s a known template extension.
  // This prevents `layouts.app` from being misread as having extension ".app".
  const DEFAULT_EXT = '.rnv';

  // Absolute paths: keep as-is, only add default extension if missing
  if (isAbsolute(n)) {
    const rawExt = extname(n);
    const hasKnownExt = rawExt && rawExt.toLowerCase() === DEFAULT_EXT;
    return hasKnownExt ? n : `${n}${DEFAULT_EXT}`;
  }

  const rawExt = extname(n);
  const hasKnownExt = rawExt && rawExt.toLowerCase() === DEFAULT_EXT;

  // If ext is not a known template ext, keep it as part of the view name.
  let base = hasKnownExt ? n.slice(0, -rawExt.length) : n;

  // Dot-notation support: layouts.app -> layouts/app.rnv
  // Only when caller did not provide path separators.
  if (!base.includes('/')) {
    base = base.replace(/\./g, '/');
  }

  // Clean up any accidental doubles
  base = base.replace(/\/+/g, '/');
  if (base.startsWith('/')) base = base.slice(1);

  return base + (hasKnownExt ? rawExt : DEFAULT_EXT);
}



function __resolvedRoot(rootDir) {
  const key = String(rootDir ?? '');
  let r = __RN_VIEW_ROOT_CACHE.get(key);
  if (!r) {
    r = resolve(key);
    __RN_VIEW_ROOT_CACHE.set(key, r);
  }
  return r;
}

/**
 * Safe resolution: prevents "../" escape outside rootDir for relative view names.
 */

// --- Component resolution cache ---
const __RN_COMPONENT_RESOLVE_CACHE = new Map();

// cacheKey -> { filePath, dependencies:Set<absPath> }
// depPath  -> Set<cacheKey>
const __RN_VIEW_ARTIFACT_DEPS = new Map();
const __RN_VIEW_DEPENDENTS = new Map();

function __rn_extractDependenciesFromSource(source) {
  const out = new Set();
  const text = String(source ?? '');
  const patterns = [
    /@extends\(\s*['"]([^'"]+)['"]\s*\)/g,
    /@include(?:If|When|Unless|First)?\(\s*['"]([^'"]+)['"]/g,
    /@component\(\s*['"]([^'"]+)['"]/g,
    /@each\(\s*['"]([^'"]+)['"]/g,
    /<x-([a-zA-Z0-9_.:-]+)(?:\s|>|\/)/g,
  ];

  for (const rx of patterns) {
    let match;
    while ((match = rx.exec(text))) {
      const value = match[1];
      if (!value) continue;
      if (rx.source.startsWith('<x-')) out.add(`components.${value.replace(/:/g, '.').replace(/-/g, '-')}`);
      else out.add(value);
    }
  }

  return Array.from(out);
}

function __rn_trackArtifactDependencies(cacheKey, filePath, source, rootDir) {
  const previous = __RN_VIEW_ARTIFACT_DEPS.get(cacheKey);
  if (previous && previous.dependencies) {
    for (const dep of previous.dependencies) {
      const set = __RN_VIEW_DEPENDENTS.get(dep);
      if (set) {
        set.delete(cacheKey);
        if (set.size === 0) __RN_VIEW_DEPENDENTS.delete(dep);
      }
    }
  }

  const dependencies = new Set();
  for (const name of __rn_extractDependenciesFromSource(source)) {
    try {
      dependencies.add(resolveViewPath(name, rootDir));
    } catch {
      // dependency may be dynamic or namespace-resolved by RawView; skip safely
    }
  }

  __RN_VIEW_ARTIFACT_DEPS.set(cacheKey, { filePath, dependencies });

  for (const dep of dependencies) {
    let set = __RN_VIEW_DEPENDENTS.get(dep);
    if (!set) {
      set = new Set();
      __RN_VIEW_DEPENDENTS.set(dep, set);
    }
    set.add(cacheKey);
  }
}

function __rn_forgetArtifactDeps(cacheKey) {
  const rec = __RN_VIEW_ARTIFACT_DEPS.get(cacheKey);
  if (!rec) return;
  for (const dep of rec.dependencies || []) {
    const set = __RN_VIEW_DEPENDENTS.get(dep);
    if (set) {
      set.delete(cacheKey);
      if (set.size === 0) __RN_VIEW_DEPENDENTS.delete(dep);
    }
  }
  __RN_VIEW_ARTIFACT_DEPS.delete(cacheKey);
}

export function resolveViewPath(viewName, rootDir) {
  const cacheKey = `${rootDir}::${viewName}`;

  if (__RN_COMPONENT_RESOLVE_CACHE.has(cacheKey)) {
    return __RN_COMPONENT_RESOLVE_CACHE.get(cacheKey);
  }

  const normalized = normalizeViewName(viewName);
  if (!normalized) {
    throw new Error('[rawnode-view] Empty view name.');
  }

  // Absolute already resolved
  if (isAbsolute(normalized)) {
    __RN_COMPONENT_RESOLVE_CACHE.set(cacheKey, normalized);
    return normalized;
  }

  const root = __resolvedRoot(rootDir);
  let full = resolve(root, normalized);

  if (full !== root && !full.startsWith(root + sep)) {
    throw new Error(`[rawnode-view] Refusing to resolve view outside root. view="${viewName}" resolved="${full}" root="${root}"`);
  }

  // If direct hit exists, use it
  try {
    // We don't await here because resolveViewPath is sync
    // Existence will be validated in load()
    __RN_COMPONENT_RESOLVE_CACHE.set(cacheKey, full);
    return full;
  } catch {}

  // ---- DASH FALLBACK FOR COMPONENTS ----
  if (normalized.startsWith('components/') && !normalized.includes('/')) {
    // components/docs-code.rnv
    const base = normalized.replace(/^components\//, '').replace(/\.rnv$/, '');

    if (base.includes('-')) {
      const parts = base.split('-');
      const namespace = parts[0];
      const rest = parts.slice(1).join('-');

      const candidate = resolve(root, `components/${namespace}/${rest}.rnv`);

      __RN_COMPONENT_RESOLVE_CACHE.set(cacheKey, candidate);
      return candidate;
    }
  }

  __RN_COMPONENT_RESOLVE_CACHE.set(cacheKey, full);
  return full;
}



const normalizeViewCompiler = (raw) => {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'legacy';
  if (s === 'legacy') return 'legacy';
  if (s.startsWith('ir')) return 'ir';
  return 'legacy';
};

function makeCacheKey(filePath, opts) {
  const compiler = normalizeViewCompiler(opts?.compiler || 'legacy');
  const target = opts?.target || 'ssr';
  const hydrate = opts?.hydrate ? 1 : 0;

  return `${filePath}|c:${compiler}|t:${target}|h:${hydrate}|cv:${COMPILER_VERSION}|dv:${DIRECTIVES_VERSION}`;
}



/**
 * Loads a template (SSR function) or a DOM module string (target="dom").
 * opts:
 *  - compiler: "legacy" | "ir"
 *  - target:   "ssr" | "dom"
 *  - hydrate:  boolean (SSR only; meaningful in IR mode)
 */
export async function load(viewName, rootDir, opts = null) {
  // const filePath = resolveViewPath(viewName, rootDir);

  // const filePath = resolveViewPath(viewName, rootDir);
  // const cacheKey = makeCacheKey(filePath, opts);

  let filePath;

// ------------------------------------------------------------
// Fast component lookup via pre-built index
// ------------------------------------------------------------
if (String(viewName).startsWith('components.')) {
  let index = __RN_COMPONENT_INDEX.get(rootDir);
  if (!index) {
    index = await __rn_buildComponentIndex(rootDir);
  }

  const normalized = normalizeViewName(viewName).replace(/\.rnv$/, '');
  const dotted = normalized.replace(/\//g, '.');

  if (index.has(dotted)) {
    filePath = index.get(dotted);
  }
}

// Fallback to normal resolution
if (!filePath) {
  filePath = resolveViewPath(viewName, rootDir);
}

const cacheKey = makeCacheKey(filePath, opts);
const selectedCache = opts?.templateCache
  && typeof opts.templateCache.getOrFetch === 'function'
    ? opts.templateCache
    : templateCache;
const compileOptions = opts
  ? { ...opts }
  : { compiler: 'legacy', target: 'ssr', hydrate: false };
delete compileOptions.templateCache;


  return await selectedCache.getOrFetch(cacheKey, async () => {
    const rawHtml = await readFile(filePath, 'utf-8');
    __rn_trackArtifactDependencies(cacheKey, filePath, rawHtml, rootDir);

    const compiled = compileWithMeta(rawHtml, compileOptions);

    if ((opts?.target || 'ssr') === 'dom') {
      // Return the module text (caller can serve it)
      return compiled.code;
    }

    // const Ctor = compiled.isAsync ? AsyncFunction : SyncFunction;
    // return new Ctor('data', 'escape', compiled.code);
        const Ctor = compiled.isAsync ? AsyncFunction : SyncFunction;

    // Better stack traces: show the view filename instead of "<anonymous>"
    const safeURL = String(filePath).replace(/\r?\n/g, '');
    const code = `${compiled.code}\n//# sourceURL=${safeURL}\n`;

    return new Ctor('data', 'escape', code);

  });
}

/**
 * Watch Mode updates
 */

export async function enableWatchMode(rootDir) {
  try {
    const root = __resolvedRoot(rootDir);
    const watcher = watch(rootDir, { recursive: true });
    const watchableExts = new Set(['.rnv', '.md']);

    for await (const event of watcher) {
      const filename = event?.filename ? String(event.filename) : '';
      if (!filename) continue;

      const rel = filename.replace(/\\/g, '/');
      const changedExt = extname(rel).toLowerCase();

      // Only react to view/document changes (keeps dev snappy when editing .css/.js/.map/etc)
      if (changedExt && !watchableExts.has(changedExt)) continue;

      const fullPath = isAbsolute(rel) ? rel : resolve(root, rel);

      if (fullPath !== root && !fullPath.startsWith(root + sep)) continue;

      __RN_COMPONENT_RESOLVE_CACHE.clear();
      __RN_COMPONENT_INDEX.delete(rootDir);

      let removed = 0;
      let cleared = false;

      for (const cache of __RN_VIEW_CACHE_REGISTRY) {
        const result = __rn_invalidateCacheByFile(cache, fullPath);
        if (result === -1) cleared = true;
        else removed += result;
      }

      if (cleared) {
        console.log(`[rawnode-view] File changed: ${rel}. Cache cleared.`);
        continue;
      }

      if (removed > 0) {
        console.log(`[rawnode-view] File changed: ${rel}. Invalidated ${removed} cached view artifact(s).`);
      }
    }
  } catch (err) {
    console.warn('[rawnode-view] Watch mode failed:', err.message);
  }
}