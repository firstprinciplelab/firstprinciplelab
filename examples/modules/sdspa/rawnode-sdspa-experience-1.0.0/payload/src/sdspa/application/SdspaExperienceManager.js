'use strict';

import {
  access,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

import {
  appRoot,
  deepFreeze,
  isPlainObject,
  normalizeRoutePath,
  safeResolve,
  sanitizeForInspection,
} from './support.js';
import { SdspaAuthoringError } from './SdspaAuthoringError.js';
import { SdspaApplicationDefinition } from './SdspaApplicationDefinition.js';
import { SdspaApplicationRegistry } from './SdspaApplicationRegistry.js';
import { SdspaConventionResolver } from './SdspaConventionResolver.js';
import { SdspaDescriptorCompiler } from './SdspaDescriptorCompiler.js';
import { SdspaPageDefinition } from './SdspaPageDefinition.js';
import { SdspaShellDefinition } from './SdspaShellDefinition.js';

export class SdspaExperienceManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.configuration = options.configuration || null;
    this.options = normalizeOptions(this.configuration?.value || this.configuration || {}, options);
    this.registry = options.registry || new SdspaApplicationRegistry(this.options.limits);
    this.conventions = options.conventions || new SdspaConventionResolver({
      viewRoot: this.options.viewRoot,
      defaultApplication: this.options.defaultApplication,
    });
    this.compiler = options.compiler || new SdspaDescriptorCompiler({
      app: this.app,
      configuration: this.configuration,
      registry: this.registry,
      conventions: this.conventions,
      exposeOrigins: this.options.exposeOrigins,
    });
    this.root = appRoot(this.app);
    this.booted = false;
    this.discoveredFiles = [];
    this.discoveredDefinitions = [];
    this.discoveredKeys = new Set();
    this.lastError = null;
    this._registerConfigurationDefaults();
  }

  registerApplication(value, options = {}) {
    return this.registry.registerApplication(value, options);
  }

  registerShell(value, options = {}) {
    return this.registry.registerShell(value, options);
  }

  registerPage(value, options = {}) {
    return this.registry.registerPage(value, options);
  }

  async boot(options = {}) {
    if (this.booted || this.options.enabled === false) return this;
    try {
      if (this.options.manifest.enabled !== false) {
        const loaded = await this.loadManifest({ required: this.options.manifest.required });
        if (!loaded && this.options.discovery.enabled) await this.discover();
      } else if (this.options.discovery.enabled) await this.discover();

      this.registerConventionRoutes(options.router || safeResolve(this.app, 'router'));
      if (this.options.freezeOnBoot) this.registry.freeze();
      this.booted = true;
      return this;
    } catch (error) {
      this.lastError = {
        at: Date.now(),
        code: error?.code || null,
        message: error?.message || String(error),
      };
      throw error;
    }
  }

  async prepareRoute(input = {}) {
    if (this.options.enabled === false) return null;
    const effective = await this.compiler.compile({ ...input, mode: 'route' });
    const route = input.route || input.req?.route || null;
    if (route) {
      route._sdspaEffective = effective;
      route._sdspaOptions = effective.options;
    }
    if (input.res) {
      if (!input.res.locals || typeof input.res.locals !== 'object') input.res.locals = Object.create(null);
      input.res.locals.__rnSdspaEffective = effective;
      input.res.locals.pageContext = effective.context;
    }
    return {
      routePath: effective.context.currentPath || input.routePath,
      ComponentClass: resolveSource(input.ComponentClass, effective.page),
      options: effective.options,
      effective,
      context: effective.context,
    };
  }

  async prepareDocument(input = {}) {
    if (this.options.enabled === false) return null;
    const route = input.route || input.req?.route || null;
    const currentPath = normalizeRoutePath(input.routePath || route?.path || input.req?.url || '/');
    const existing = input.res?.locals?.__rnSdspaEffective || null;
    if (
      existing?.context?.currentPath === currentPath &&
      input.options?.forceRecompile !== true
    ) {
      return { options: existing.options, effective: existing, context: existing.context, reused: true };
    }
    const source = input.source || input.options?.view || route?._sdspaSource || null;
    const effective = await this.compiler.compile({
      ...input,
      route,
      ComponentClass: source,
      mode: 'document',
    });
    if (input.res) {
      if (!input.res.locals || typeof input.res.locals !== 'object') input.res.locals = Object.create(null);
      input.res.locals.__rnSdspaEffective = effective;
      input.res.locals.pageContext = effective.context;
    }
    return { options: effective.options, effective, context: effective.context };
  }

  async prepareView(input = {}) {
    const prepared = await this.prepareDocument(input);
    if (!prepared) {
      return {
        options: input.options || {},
        data: isPlainObject(input.data) ? input.data : {},
        effective: null,
        context: null,
      };
    }

    const options = prepared.options || {};
    const supplied = isPlainObject(input.data) ? input.data : {};
    const layoutData = isPlainObject(options.layoutData) ? options.layoutData : {};
    const props = isPlainObject(options.props) ? options.props : {};
    const context = prepared.context || options.__sdspaEffective?.context || null;

    return {
      ...prepared,
      options,
      data: {
        ...layoutData,
        ...props,
        ...supplied,
        __rnSdspaOptions: options,
        ...(context ? {
          pageContext: supplied.pageContext || context,
          $pageContext: supplied.$pageContext || context,
        } : {}),
      },
    };
  }

  async explain(input = {}) {
    const route = typeof input === 'string'
      ? findRoute(safeResolve(this.app, 'router'), input)
      : input.route || null;
    const routePath = input.path || route?.path || (typeof input === 'string' ? input : '/');
    const options = route?._sdspaOptions || input.options || {};
    const source = route?._sdspaSource || input.source || options.view || null;
    const effective = route?._sdspaEffective || await this.compiler.compile({
      route,
      routePath,
      ComponentClass: source,
      options,
      mode: 'explain',
    });
    return effective.toJSON({ context: true, origins: true });
  }

  registerConventionRoutes(router) {
    if (!router?.sdspa) return 0;
    let count = 0;
    for (const page of [...new Set(this.registry.pages.values())].sort((left, right) => left.path.localeCompare(right.path))) {
      if (!page.enabled || page.autoRoute === false || router.has?.('GET', page.path)) continue;
      const source = page.source || page.view;
      router.sdspa(page.path, source, {
        application: page.application,
        pageDefinition: page,
      });
      if (page.routeName) router.name(page.routeName);
      count++;
    }
    return count;
  }

  async discover() {
    if (!this.options.discovery.enabled) return [];
    const discovered = [];
    for (const [kind, relative] of Object.entries(this.options.discovery.paths)) {
      const root = path.resolve(this.root, relative);
      if (!isWithin(this.root, root)) throw new SdspaAuthoringError(`Discovery path '${relative}' escapes the application root.`, { code: 'SDSPA_DISCOVERY_PATH_ESCAPE' });
      const files = await walk(root, this.options.discovery.maxFiles);
      for (const file of files) {
        const target = await realpath(file).catch(() => file);
        if (!isWithin(root, target)) throw new SdspaAuthoringError(`Discovered definition '${file}' escapes its configured root.`, { code: 'SDSPA_DISCOVERY_SYMLINK_ESCAPE' });
        const imported = await import(`${pathToFileURL(target).href}?sdspa=${encodeURIComponent(String((await stat(target)).mtimeMs))}`);
        let exportName = 'default';
        let definition = imported.default;
        if (!definition) {
          exportName = Object.keys(imported).find((key) => /Definition$|Application$|Page$|Layout$|Shell$/.test(key)) || '';
          definition = exportName ? imported[exportName] : null;
        }
        if (!definition) continue;
        const registered = this._registerDiscovered(kind, definition);
        const module = path.relative(this.root, target).split(path.sep).join('/');
        const record = deepFreeze({
          kind: normalizeDefinitionKind(kind),
          id: registered.id,
          module,
          export: exportName,
          fingerprint: registered.fingerprint,
        });
        const key = definitionKey(record.kind, record.id);
        if (!this.discoveredKeys.has(key)) {
          this.discoveredKeys.add(key);
          this.discoveredDefinitions.push(record);
        }
        discovered.push(module);
      }
    }
    this.discoveredFiles = discovered;
    return discovered;
  }

  async loadManifest(options = {}) {
    const file = path.resolve(this.root, this.options.manifest.path);
    try {
      const source = await readFile(file, 'utf8');
      const manifest = JSON.parse(source);
      if (![1, 2].includes(Number(manifest.schemaVersion || 1))) {
        throw new SdspaAuthoringError(`Unsupported SDSPA application manifest schema '${manifest.schemaVersion}'.`, {
          code: 'SDSPA_APPLICATION_MANIFEST_SCHEMA_UNSUPPORTED',
          fix: 'Recompile the manifest with node raw sdspa:compile.',
        });
      }
      for (const record of manifest.definitions || []) await this._loadManifestDefinition(record);
      for (const application of manifest.applications || []) this.registerApplication(application, { replace: true });
      for (const shell of manifest.shells || manifest.layouts || []) this.registerShell(shell, { replace: true });
      for (const page of manifest.pages || []) this.registerPage(page, { replace: true });
      return manifest;
    } catch (error) {
      if (error.code === 'ENOENT' && options.required !== true) return null;
      if (error.code === 'ENOENT') {
        throw new SdspaAuthoringError(`Required SDSPA application manifest is missing: ${this.options.manifest.path}`, {
          code: 'SDSPA_APPLICATION_MANIFEST_REQUIRED',
          fix: 'Run node raw sdspa:compile before production deployment.',
        });
      }
      throw error;
    }
  }

  async compileManifest(options = {}) {
    const target = path.resolve(this.root, options.path || this.options.manifest.path);
    if (!isWithin(this.root, target)) throw new SdspaAuthoringError('SDSPA manifest path escapes application root.', { code: 'SDSPA_MANIFEST_PATH_ESCAPE' });

    const inline = {
      applications: inlineDefinitions(this.registry.applications, 'application', this.discoveredKeys),
      shells: inlineDefinitions(this.registry.shells, 'layout', this.discoveredKeys),
      pages: inlineDefinitions(this.registry.pages, 'page', this.discoveredKeys),
    };
    for (const [kind, entries] of Object.entries(inline)) {
      for (const entry of entries) assertManifestSerializable(entry, kind);
    }

    const manifest = deepFreeze({
      schemaVersion: 2,
      protocolVersion: 3,
      generatedAt: new Date().toISOString(),
      generatedBy: 'rawnode-sdspa-experience',
      definitions: [...this.discoveredDefinitions]
        .sort((left, right) => `${left.kind}:${left.id}`.localeCompare(`${right.kind}:${right.id}`)),
      ...inline,
      counts: {
        definitions: this.discoveredDefinitions.length,
        applications: inline.applications.length,
        shells: inline.shells.length,
        pages: inline.pages.length,
      },
    });
    if (options.write !== false) await atomicJson(target, manifest);
    return deepFreeze({ file: target, manifest });
  }

  snapshot() {
    return deepFreeze({
      enabled: this.options.enabled,
      booted: this.booted,
      root: this.root,
      options: sanitizeForInspection(this.options),
      registry: this.registry.snapshot(),
      discoveredFiles: [...this.discoveredFiles],
      discoveredDefinitions: [...this.discoveredDefinitions],
      lastError: this.lastError,
    });
  }

  _registerConfigurationDefaults() {
    const configuration = this.configuration?.value || this.configuration || {};
    const defaultShell = new SdspaShellDefinition({
      id: this.options.defaultShell,
      view: configuration.layout || 'layouts.app',
      target: configuration.layoutTarget || '#rn-layout',
      pageTarget: configuration.target || '#app',
      version: '1',
      compatibilityKey: this.options.defaultShellKey || null,
      buildId: process.env.RAWNODE_BUILD_ID || process.env.APP_BUILD_ID || null,
      defaults: {
        morph: configuration.morph,
        preserveScroll: configuration.preserveScroll,
        titleStrategy: configuration.titleStrategy,
        cache: configuration.cache,
        prefetch: configuration.prefetch,
        history: configuration.history,
        focus: configuration.focus,
        scroll: configuration.scroll,
      },
    });
    this.registerShell(defaultShell, { replace: true });
    this.registerApplication(new SdspaApplicationDefinition({
      id: this.options.defaultApplication,
      name: 'Default SDSPA Application',
      basePath: '/',
      shell: defaultShell.id,
      layouts: [defaultShell.id],
      defaults: {},
      discovery: { autoRoutes: false },
    }), { replace: true });

    for (const shell of this.options.shells) this.registerShell(shell, { replace: true });
    for (const application of this.options.applications) this.registerApplication(application, { replace: true });
    for (const page of this.options.pages) this.registerPage(page, { replace: true });
  }

  _registerDiscovered(kind, definition) {
    if (kind === 'applications') return this.registerApplication(definition, { replace: false });
    if (kind === 'shells' || kind === 'layouts') return this.registerShell(definition, { replace: false });
    if (kind === 'pages') return this.registerPage(definition, { replace: false });
    throw new SdspaAuthoringError(`Unsupported discovered SDSPA definition kind '${kind}'.`, {
      code: 'SDSPA_DISCOVERY_KIND_UNSUPPORTED',
    });
  }

  async _loadManifestDefinition(record = {}) {
    const kind = normalizeDefinitionKind(record.kind);
    const relative = String(record.module || '').trim().replaceAll('\\', '/');
    if (!relative || relative.startsWith('/') || relative.split('/').includes('..')) {
      throw new SdspaAuthoringError(`Unsafe SDSPA manifest module '${relative}'.`, {
        code: 'SDSPA_MANIFEST_MODULE_UNSAFE',
      });
    }
    const configuredRoot = discoveryRootForKind(this.options.discovery.paths, kind);
    const allowedRoot = path.resolve(this.root, configuredRoot);
    const target = path.resolve(this.root, relative);
    if (!isWithin(this.root, target) || !isWithin(allowedRoot, target)) {
      throw new SdspaAuthoringError(`SDSPA manifest module '${relative}' is outside its configured definition root.`, {
        code: 'SDSPA_MANIFEST_MODULE_OUTSIDE_ROOT',
        details: { kind, configuredRoot },
      });
    }
    await access(target);
    const canonical = await realpath(target);
    if (!isWithin(allowedRoot, canonical)) {
      throw new SdspaAuthoringError(`SDSPA manifest module '${relative}' resolves outside its configured definition root.`, {
        code: 'SDSPA_MANIFEST_MODULE_SYMLINK_ESCAPE',
      });
    }
    const imported = await import(pathToFileURL(canonical).href);
    const exportName = String(record.export || 'default');
    const definition = exportName === 'default' ? imported.default : imported[exportName];
    if (!definition) {
      throw new SdspaAuthoringError(`SDSPA manifest export '${exportName}' was not found in '${relative}'.`, {
        code: 'SDSPA_MANIFEST_EXPORT_MISSING',
      });
    }
    const registered = this._registerDiscovered(kindPlural(kind), definition);
    if (record.id && registered.id !== String(record.id)) {
      throw new SdspaAuthoringError(`SDSPA manifest identity mismatch for '${relative}'.`, {
        code: 'SDSPA_MANIFEST_IDENTITY_MISMATCH',
        details: { expected: record.id, actual: registered.id },
      });
    }
    if (record.fingerprint && registered.fingerprint !== record.fingerprint) {
      throw new SdspaAuthoringError(`SDSPA manifest fingerprint mismatch for '${relative}'.`, {
        code: 'SDSPA_MANIFEST_FINGERPRINT_MISMATCH',
        fix: 'Recompile the SDSPA manifest after changing a definition.',
        details: { expected: record.fingerprint, actual: registered.fingerprint },
      });
    }
    return registered;
  }
}

function normalizeOptions(configuration, options) {
  const source = configuration.authoring || configuration.experience?.authoring || {};
  const production = ['production', 'prod'].includes(String(process.env.NODE_ENV || process.env.APP_ENV || '').toLowerCase());
  return {
    enabled: source.enabled !== false,
    defaultApplication: String(source.defaultApplication || 'default'),
    defaultShell: String(source.defaultShell || 'default'),
    defaultShellKey: source.defaultShellKey || null,
    viewRoot: String(source.viewRoot || 'sdspa.pages'),
    exposeOrigins: source.exposeOrigins === true,
    freezeOnBoot: source.freezeOnBoot ?? production,
    applications: Array.isArray(source.applications) ? source.applications : [],
    shells: Array.isArray(source.shells) ? source.shells : [],
    pages: Array.isArray(source.pages) ? source.pages : [],
    discovery: {
      enabled: source.discovery?.enabled ?? !production,
      maxFiles: Math.max(1, Number(source.discovery?.maxFiles || 10_000)),
      paths: {
        applications: source.discovery?.paths?.applications || 'app/Sdspa/Applications',
        shells: source.discovery?.paths?.shells || source.discovery?.paths?.layouts || 'app/Sdspa/Layouts',
        pages: source.discovery?.paths?.pages || 'app/Sdspa/Pages',
      },
    },
    manifest: {
      enabled: source.manifest?.enabled !== false,
      required: source.manifest?.required ?? production,
      path: source.manifest?.path || 'storage/framework/sdspa/application-manifest.json',
    },
    limits: {
      maxApplications: source.limits?.maxApplications || 256,
      maxShells: source.limits?.maxShells || 1_024,
      maxPages: source.limits?.maxPages || 50_000,
    },
    ...options,
  };
}

function resolveSource(source, page) {
  if (source && typeof source !== 'string') return source;
  return page?.source || page?.view || source;
}

function findRoute(router, value) {
  if (!router) return null;
  const text = String(value || '');
  return router.routes?.find?.((route) => route.name === text || route.path === normalizeRoutePath(text)) || null;
}

async function walk(root, maximum, output = []) {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return output;
    throw error;
  }
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (output.length >= maximum) throw new SdspaAuthoringError(`SDSPA discovery exceeds ${maximum} files.`, { code: 'SDSPA_DISCOVERY_LIMIT' });
    const file = path.join(root, entry.name);
    if (entry.isDirectory()) await walk(file, maximum, output);
    else if (entry.isFile() && /\.(?:m?js)$/i.test(entry.name)) output.push(file);
  }
  return output;
}

function isWithin(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function atomicJson(target, value) {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o644 });
  await rename(temporary, target);
}


function normalizeDefinitionKind(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (['application', 'applications'].includes(normalized)) return 'application';
  if (['layout', 'layouts', 'shell', 'shells'].includes(normalized)) return 'layout';
  if (['page', 'pages'].includes(normalized)) return 'page';
  throw new SdspaAuthoringError(`Unsupported SDSPA definition kind '${value}'.`, {
    code: 'SDSPA_DEFINITION_KIND_UNSUPPORTED',
  });
}

function kindPlural(kind) {
  if (kind === 'application') return 'applications';
  if (kind === 'layout') return 'shells';
  return 'pages';
}

function definitionKey(kind, id) {
  return `${normalizeDefinitionKind(kind)}:${String(id || '')}`;
}

function discoveryRootForKind(paths, kind) {
  if (kind === 'application') return paths.applications;
  if (kind === 'layout') return paths.shells || paths.layouts;
  return paths.pages;
}

function inlineDefinitions(map, kind, discoveredKeys) {
  return [...new Set(map.values())]
    .filter((definition) => !discoveredKeys.has(definitionKey(kind, definition.id)))
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((definition) => definition.toManifest?.() || definition.toJSON?.({ fingerprint: false }) || definition);
}

function assertManifestSerializable(value, label, seen = new WeakSet()) {
  if (typeof value === 'function') {
    throw new SdspaAuthoringError(`SDSPA ${label} manifest contains a function that has no module identity.`, {
      code: 'SDSPA_MANIFEST_FUNCTION_REQUIRES_MODULE',
      fix: 'Move the definition to its convention directory and recompile the manifest.',
    });
  }
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) {
    throw new SdspaAuthoringError(`SDSPA ${label} manifest contains a circular value.`, {
      code: 'SDSPA_MANIFEST_CIRCULAR_VALUE',
    });
  }
  seen.add(value);
  try {
    for (const child of Object.values(value)) assertManifestSerializable(child, label, seen);
  } finally {
    seen.delete(value);
  }
}

export default SdspaExperienceManager;
