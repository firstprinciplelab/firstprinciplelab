'use strict';

import {
  assertRecord,
  cloneSafe,
  deepFreeze,
  normalizeIdentifier,
  normalizeViewName,
} from '../support/index.js';

export { deepFreeze } from '../support/index.js';

export const VIEW_DEFINITION_KINDS =
  Object.freeze([
    'view',
    'layout',
    'component',
    'partial',
    'macro',
    'helper',
    'filter',
    'directive',
    'global',
    'composer',
    'creator',
    'namespace',
    'theme',
    'tenant',
    'markdown-extension',
    'markdown-transform',
    'universal-view',
    'island',
    'companion',
    'integration',
    'story',
    'fixture',
  ]);

export function normalizeStringList(
  value,
) {
  return Object.freeze([
    ...new Set(
      (
        Array.isArray(value)
          ? value
          : value === null
            || value === undefined
            ? []
            : [value]
      )
        .map(
          (entry) => (
            String(entry).trim()
          ),
        )
        .filter(Boolean),
    ),
  ]);
}

export function normalizeSecurity(
  value = {},
) {
  const input =
    assertRecord(
      value || {},
      'View security contract',
    );

  return deepFreeze({
    allowRaw:
      input.allowRaw === true,

    allowInlineScripts:
      input.allowInlineScripts
      === true,

    allowInlineStyles:
      input.allowInlineStyles
      === true,

    sameOrigin:
      input.sameOrigin !== false,

    trustedHtmlOnly:
      input.trustedHtmlOnly
      !== false,

    allowedModulePrefixes:
      normalizeStringList(
        input.allowedModulePrefixes
        || [
          '#',
          '/assets/js/',
        ],
      ),

    metadata:
      cloneSafe(
        input.metadata || {},
      ),
  });
}

export class ViewDefinition {
  static kind = 'view';
  static id = null;
  static version = '1.0.0';
  static view = null;
  static source = null;
  static format = 'rnv';
  static layout = null;
  static variables = Object.freeze({});
  static assets = Object.freeze([]);
  static modules = Object.freeze([]);
  static dependencies = Object.freeze([]);
  static cache = Object.freeze({
    enabled: true,
    ttlMs: 0,
  });
  static security = Object.freeze({
    sameOrigin: true,
    trustedHtmlOnly: true,
  });
  static metadata = Object.freeze({});

  static describe() {
    const kind =
      String(this.kind || 'view');

    if (
      !VIEW_DEFINITION_KINDS
        .includes(kind)
    ) {
      throw new TypeError(
        `Unsupported View definition kind [${kind}].`,
      );
    }

    const id =
      normalizeIdentifier(
        this.id || this.name,
        'View definition id',
      );

    const view =
      this.view === null
      || this.view === undefined
        ? null
        : normalizeViewName(
            this.view,
            'View definition view',
          );

    const variables =
      assertRecord(
        this.variables || {},
        `View definition [${id}] variables`,
      );

    return deepFreeze({
      kind,
      id,
      version:
        String(
          this.version || '1.0.0',
        ),

      view,

      source:
        this.source == null
          ? null
          : String(this.source),

      format:
        String(
          this.format || 'rnv',
        ).toLowerCase(),

      layout:
        this.layout == null
          ? null
          : String(this.layout),

      variables:
        cloneSafe(variables),

      assets:
        normalizeStringList(
          this.assets,
        ),

      modules:
        normalizeStringList(
          this.modules,
        ),

      dependencies:
        normalizeStringList(
          this.dependencies,
        ),

      cache:
        deepFreeze({
          enabled:
            this.cache?.enabled
            !== false,

          ttlMs:
            Math.max(
              0,
              Number(
                this.cache?.ttlMs,
              ) || 0,
            ),

          private:
            this.cache?.private
            === true,
        }),

      security:
        normalizeSecurity(
          this.security,
        ),

      metadata:
        cloneSafe(
          this.metadata || {},
        ),

      class: this,
    });
  }
}

export default ViewDefinition;
