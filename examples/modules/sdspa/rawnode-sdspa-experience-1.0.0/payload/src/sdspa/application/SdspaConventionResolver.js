'use strict';

import {
  kebab,
  normalizeRoutePath,
  routeNameFromPath,
  viewNameFromPath,
} from './support.js';
import { SdspaConventionError } from './SdspaAuthoringError.js';
import { SdspaPageDefinition } from './SdspaPageDefinition.js';

export class SdspaConventionResolver {
  constructor(options = {}) {
    this.viewRoot = String(options.viewRoot || 'sdspa.pages');
    this.defaultApplication = String(options.defaultApplication || 'default');
  }

  page(input = {}) {
    const source = input.source ?? input.ComponentClass ?? input.view ?? null;
    const application = input.application || null;
    const path = normalizeRoutePath(input.path || input.routePath || source?.path || '/');
    const explicit = input.definition || input.pageDefinition || input.options?.pageDefinition || null;
    if (explicit) return SdspaPageDefinition.from(explicit);
    if (source instanceof SdspaPageDefinition) return source;
    if (typeof source === 'function' && isDefinitionClass(source)) return SdspaPageDefinition.from(source);

    const options = input.options || {};
    const relativeNamespace = application?.namespace || application?.id || this.defaultApplication;
    const view = typeof source === 'string'
      ? source
      : options.view || viewNameFromPath(path, {
        basePath: application?.basePath || '/',
        namespace: relativeNamespace,
        viewRoot: application?.viewRoot || this.viewRoot,
      });
    const id = String(
      options.pageId
        || options.id
        || kebab(options.name || routeNameFromPath(path, application?.routeNamePrefix || ''))
        || 'page',
    );

    if (!view) {
      throw new SdspaConventionError(
        `Unable to infer a View for SDSPA page '${path}'.`,
        {
          code: 'SDSPA_VIEW_INFERENCE_FAILED',
          path,
          fix: 'Pass a view string to Router.sdspa(path, view), set static view on the page class, or configure application.viewRoot.',
        },
      );
    }

    return new SdspaPageDefinition({
      id,
      application: application?.id || options.application || null,
      path,
      routeName: options.name || routeNameFromPath(path, application?.routeNamePrefix || ''),
      view,
      title: options.title ?? null,
      description: options.description || '',
      metadata: {
        convention: true,
        inferredFrom: typeof source === 'string' ? 'view-string' : 'route-path',
      },
    });
  }
}

function isDefinitionClass(Target) {
  if (!Target || typeof Target !== 'function') return false;
  return Target === SdspaPageDefinition
    || Target.prototype instanceof SdspaPageDefinition
    || Target.kind === 'page'
    || Object.prototype.hasOwnProperty.call(Target, 'path')
    || Object.prototype.hasOwnProperty.call(Target, 'view');
}

export default SdspaConventionResolver;
