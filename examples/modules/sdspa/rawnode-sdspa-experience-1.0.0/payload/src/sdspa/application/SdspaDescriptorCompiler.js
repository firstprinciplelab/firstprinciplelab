'use strict';

import {
  clone,
  isPlainObject,
  normalizeRoutePath,
  resolveProvider,
  safeResolve,
  sanitizeForInspection,
} from './support.js';
import { mergeDescriptorLayers } from './merge.js';
import { SdspaPageContext } from './SdspaPageContext.js';
import { SdspaShellDefinition } from './SdspaShellDefinition.js';
import { SdspaEffectiveDescriptor } from './SdspaEffectiveDescriptor.js';
import { SdspaAuthorizationError, SdspaAuthoringError } from './SdspaAuthoringError.js';

export class SdspaDescriptorCompiler {
  constructor(options = {}) {
    this.app = options.app || null;
    this.configuration = options.configuration || null;
    this.registry = options.registry || null;
    this.conventions = options.conventions || null;
    this.exposeOrigins = options.exposeOrigins === true;
  }

  async compile(input = {}) {
    const req = input.req || null;
    const res = input.res || null;
    const route = input.route || req?.route || null;
    const routePath = normalizeRoutePath(input.routePath || route?.path || req?.url || '/');
    const explicitOptions = isPlainObject(input.options) ? input.options : {};
    const application = this._application(input, routePath, route, explicitOptions);
    const page = this._page(input, routePath, application, explicitOptions);
    const shell = this._shell(input, application, page, explicitOptions);
    let context = SdspaPageContext.create({
      app: req?.app || res?.app || this.app,
      req,
      res,
      route,
      routeName: explicitOptions.name || route?.name || page.routeName || null,
      path: routePath,
      application,
      shell,
      page,
      metadata: {
        source: input.mode || 'route',
      },
    });

    await this._authorize(application.authorize, context, 'application');
    await this._authorize(page.authorize, context, 'page');
    await this._authorize(explicitOptions.authorize, context, 'route');

    const globalLayer = globalOptions(this.configuration?.value || this.configuration || {});
    const applicationLayer = {
      ...application.defaults,
      middleware: application.middleware,
      security: application.security,
      application: application.id,
    };
    const shellLayer = {
      ...shell.defaults,
      layout: shell.view,
      target: shell.pageTarget,
      layoutTarget: shell.target,
      layoutVersion: shell.version,
      layoutKey: shell.compatibilityKey,
      buildId: shell.buildId,
      importMapBuildId: shell.importMapBuildId,
      importMapHash: shell.importMapHash,
      ...(shell.assets.length ? { layoutAssets: shell.assets } : {}),
      ...(shell.modules.length ? { modules: shell.modules } : {}),
      ...(shell.regions.length ? { regions: shell.regions } : {}),
      security: shell.security,
      shell: shell.id,
    };
    const groupLayer = route?.meta?.sdspaDefaults || explicitOptions.__sdspaGroupDefaults || {};
    const pageLayer = declaredPageLayer(page);
    const requestLayer = explicitOptions.requestOverrides || req?.sdspaOverrides || res?.locals?.sdspaOverrides || {};
    const routeLayer = omitInternal(explicitOptions);
    const merged = mergeDescriptorLayers([
      { name: 'global', value: globalLayer, precedence: 10 },
      { name: `application:${application.id}`, value: applicationLayer, precedence: 20 },
      { name: `shell:${shell.id}`, value: shellLayer, precedence: 30 },
      { name: 'route-group', value: groupLayer, precedence: 40 },
      { name: `page:${page.id}`, value: pageLayer, precedence: 50 },
      { name: 'route', value: routeLayer, precedence: 60 },
      { name: 'request', value: requestLayer, precedence: 70 },
    ]);

    const applicationData = object(await resolveProvider(application.data, context, {}));
    context = context.with({ data: applicationData });
    const applicationLayoutData = object(await resolveProvider(application.layoutData, context, {}));
    const shellData = object(await resolveProvider(shell.layoutData ?? shell.data, context, {}));
    const pageData = object(await page.resolveData(context));
    const pageLayoutData = object(await page.resolveLayoutData(context));
    const routeProps = object(await resolveLegacyProvider(explicitOptions.props, req, res, context, {}));
    const routeLayoutData = object(await resolveLegacyProvider(explicitOptions.layoutData, req, res, context, {}));
    const menuProvider = explicitOptions.menu ?? page.metadata?.menu ?? shell.menu ?? application.menu;
    const menu = await resolveProvider(menuProvider, context, null);
    const title = await resolveTitle(explicitOptions, page, context);
    const description = explicitOptions.description ?? merged.value.description ?? page.description ?? '';
    const head = await resolveHead(explicitOptions, page, context);

    const options = {
      ...merged.value,
      name: merged.value.name || page.routeName || route?.name || page.id,
      pageId: merged.value.pageId || page.id,
      application: application.id,
      shell: shell.id,
      view: merged.value.view || page.view,
      title,
      head,
      props: {
        ...clone(applicationData),
        ...clone(pageData),
        ...clone(routeProps),
        title,
        description,
        pageContext: context,
        $pageContext: context,
      },
      layoutData: {
        ...clone(applicationData),
        ...clone(applicationLayoutData),
        ...clone(shellData),
        ...clone(pageLayoutData),
        ...clone(routeLayoutData),
        ...(menu == null ? {} : {
          navigation: clone(menu),
          menu: clone(menu),
          appMenu: clone(menu),
        }),
        title,
        description,
        pageContext: context,
        $pageContext: context,
        currentPath: context.currentPath,
        currentRouteName: context.routeName,
      },
      meta: {
        ...(isPlainObject(merged.value.meta) ? merged.value.meta : {}),
        ...(isPlainObject(merged.value.metadata) ? merged.value.metadata : {}),
        sdspa: {
          application: application.id,
          shell: shell.id,
          page: page.id,
          fingerprint: null,
        },
      },
    };

    delete options.requestOverrides;
    delete options.authorize;
    delete options.menu;
    delete options.metadata;
    delete options.__sdspaGroupDefaults;

    const effective = new SdspaEffectiveDescriptor({
      application,
      shell,
      page,
      context,
      options,
      origins: merged.origins,
      layers: merged.layers,
    });
    options.meta.sdspa.fingerprint = effective.fingerprint;
    if (this.exposeOrigins || this.configuration?.value?.diagnostics?.enabled === true) {
      options.meta.sdspa.origins = sanitizeForInspection(effective.origins);
    }
    Object.defineProperty(options, '__sdspaEffective', {
      value: effective,
      enumerable: false,
      configurable: false,
      writable: false,
    });

    return effective;
  }

  _application(input, routePath, route, options) {
    const requested = options.application
      || options.appId
      || route?.meta?.sdspaApplication
      || input.application
      || input.pageDefinition?.application
      || input.definition?.application;
    const application = requested
      ? this.registry?.application(requested)
      : this.registry?.applicationForPath(routePath)
        || this.registry?.application(this.configuration?.value?.authoring?.defaultApplication || 'default');
    if (!application) {
      throw new SdspaAuthoringError(`No SDSPA application owns '${routePath}'.`, {
        code: 'SDSPA_APPLICATION_NOT_RESOLVED',
        path: routePath,
        fix: 'Register an SdspaApplicationDefinition, set route.application(id), or configure sdspa.authoring.defaultApplication.',
      });
    }
    return application;
  }

  _page(input, routePath, application, options) {
    const requestedPage = typeof options.pageId === 'string'
      ? options.pageId
      : typeof options.page === 'string'
        ? options.page
        : null;
    return this.registry?.page(requestedPage)
      || this.registry?.pageForPath(routePath)
      || this.conventions?.page({
        source: input.ComponentClass || input.source || options.view,
        definition: options.pageDefinition || input.pageDefinition,
        routePath,
        path: routePath,
        application,
        options,
      });
  }

  _shell(input, application, page, options) {
    const requested = options.shell
      || options.layout
      || page.declared?.shell
      || page.declared?.layout
      || application.shell
      || application.layouts?.[0]
      || this.configuration?.value?.layout;
    const shell = this.registry?.shell(requested);
    if (shell) return shell;
    if (typeof requested === 'string' && requested.trim()) {
      return new SdspaShellDefinition({
        id: requested,
        view: requested,
        target: options.layoutTarget || this.configuration?.value?.layoutTarget || '#rn-layout',
        pageTarget: options.target || this.configuration?.value?.target || '#app',
        version: options.layoutVersion || '1',
        compatibilityKey: options.layoutKey || options.layoutCompatibilityKey || null,
        buildId: options.buildId || null,
      });
    }
    throw new SdspaAuthoringError(`No SDSPA shell is configured for page '${page.id}'.`, {
      code: 'SDSPA_SHELL_NOT_RESOLVED',
      page: page.id,
      application: application.id,
      fix: 'Set application.shell, register an SdspaShellDefinition, or pass route.layout(view).',
    });
  }

  async _authorize(authorizer, context, source) {
    if (authorizer == null || authorizer === true) return;
    if (authorizer === false) {
      throw new SdspaAuthorizationError('This SDSPA page is disabled by its authorization contract.', {
        details: { source },
      });
    }
    if (typeof authorizer === 'function') {
      const result = await authorizer(context);
      if (result === true || result?.allowed === true || result?.ok === true) return;
      throw new SdspaAuthorizationError(result?.message || 'This SDSPA page is not authorized.', {
        code: result?.code,
        status: result?.status,
        details: { source, result: sanitizeForInspection(result) },
      });
    }
    const ability = String(authorizer).trim();
    if (!ability) return;
    const authContext = context.auth;
    if (typeof authContext?.authorize === 'function') {
      await authContext.authorize(ability);
      return;
    }
    const auth = safeResolve(context.app, ['auth'], null);
    if (typeof auth?.authorize === 'function') {
      await auth.authorize(ability, context.user, context);
      return;
    }
    const gate = safeResolve(context.app, ['gate', 'auth.gate'], null) || auth?.gate?.();
    if (typeof gate?.authorize === 'function') {
      await gate.authorize(ability, context.user, context);
      return;
    }
    if (typeof gate?.allows === 'function') {
      const allowed = await gate.allows(ability, context.user, context);
      if (allowed) return;
      throw new SdspaAuthorizationError('This action is unauthorized.', {
        details: { source, ability },
      });
    }
    throw new SdspaAuthoringError(
      `Authorization ability '${ability}' cannot be evaluated because no Auth/Gate service is available.`,
      {
        code: 'SDSPA_AUTHORIZER_UNAVAILABLE',
        fix: 'Register RawNode Auth/Access, or use a function authorizer for this page.',
      },
    );
  }
}

function object(value) {
  return isPlainObject(value) ? value : {};
}

async function resolveLegacyProvider(provider, req, res, context, fallback) {
  if (provider === undefined) return fallback;
  if (typeof provider !== 'function') return provider;
  return await provider(req, res, context);
}

async function resolveTitle(options, page, context) {
  if (options.title !== undefined) return await resolveLegacyProvider(options.title, context.req, context.res, context, null);
  return await page.resolveTitle(context);
}

async function resolveHead(options, page, context) {
  if (options.head !== undefined) return await resolveLegacyProvider(options.head, context.req, context.res, context, {});
  return await page.resolveHead(context);
}

function declaredPageLayer(page) {
  const output = Object.create(null);
  for (const [key, value] of Object.entries(page.declared || {})) {
    if (key === 'application' || key === 'path' || key === 'routeName' || key === 'autoRoute') continue;
    if (key === 'pageModules') output.modules = value;
    else output[key] = value;
  }
  output.view = page.view;
  output.pageId = page.id;
  if (page.routeName) output.name = page.routeName;
  return output;
}

function globalOptions(configuration) {
  return {
    layout: configuration.layout,
    target: configuration.target,
    layoutTarget: configuration.layoutTarget,
    layoutOnSpa: configuration.layoutOnSpa,
    morph: configuration.morph,
    preserveScroll: configuration.preserveScroll,
    titleStrategy: configuration.titleStrategy,
    regions: configuration.regions,
    middleware: configuration.middleware,
    cache: configuration.cache,
    prefetch: configuration.prefetch,
    history: configuration.history,
    focus: configuration.focus,
    scroll: configuration.scroll,
    security: configuration.security,
  };
}

function omitInternal(value) {
  const output = Object.create(null);
  for (const [key, child] of Object.entries(value || {})) {
    if (['pageDefinition', 'requestOverrides', '__sdspaGroupDefaults', 'application', 'appId', 'shell'].includes(key)) continue;
    output[key] = child;
  }
  return output;
}

export default SdspaDescriptorCompiler;
