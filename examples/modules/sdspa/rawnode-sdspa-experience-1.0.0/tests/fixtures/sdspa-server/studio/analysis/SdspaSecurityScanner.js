'use strict';

import { deepFreeze } from '../support/index.js';
import {
  DEFAULT_INERT_SCRIPT_TYPES,
  findDisallowedScriptElement,
} from '../../security/SdspaScriptClassifier.js';

const JAVASCRIPT_URL =
  /(?:href|src)\s*=\s*["']\s*javascript:/i;

export class SdspaSecurityScanner {
  constructor(options = {}) {
    this.options = Object.freeze({
      sameOrigin:
        options.sameOrigin !== false,

      rejectInlineScripts:
        options.rejectInlineScripts !== false,

      allowedModulePrefixes:
        options.allowedModulePrefixes
        || ['#', '/assets/js/'],

      allowedOrigins:
        options.allowedOrigins || [],

      allowedInertScriptTypes:
        Object.freeze([
          ...new Set(
            (
              options.allowedInertScriptTypes
              || DEFAULT_INERT_SCRIPT_TYPES
            )
              .map((value) => (
                String(value)
                  .trim()
                  .toLowerCase()
              ))
              .filter(Boolean),
          ),
        ]),
    });
  }

  scan(input = {}) {
    const issues = [];

    for (const page of input.pages || []) {
      if (
        page.security?.sameOrigin === false
        && this.options.sameOrigin
      ) {
        issues.push({
          level: 'error',
          code: 'SDSPA_SAME_ORIGIN_DISABLED',
          page: page.id,
        });
      }

      for (const module of page.modules || []) {
        const specifier =
          typeof module === 'string'
            ? module
            : module.specifier;

        const reference =
          typeof module === 'string'
          && /^[a-z0-9][a-z0-9._-]*$/i
            .test(module);

        if (
          specifier
          && !reference
          && !this.options.allowedModulePrefixes
            .some((prefix) => (
              String(specifier)
                .startsWith(prefix)
            ))
        ) {
          issues.push({
            level: 'error',
            code: 'SDSPA_MODULE_PREFIX_DENIED',
            page: page.id,
            specifier,
          });
        }
      }

      const html = String(
        page.metadata?.staticHtml
        || '',
      );

      if (this.options.rejectInlineScripts) {
        const disallowed =
          findDisallowedScriptElement(
            html,
            {
              allowedInertScriptTypes:
                this.options
                  .allowedInertScriptTypes,
            },
          );

        if (disallowed) {
          issues.push({
            level: 'error',
            code: 'SDSPA_INLINE_SCRIPT_REJECTED',
            page: page.id,
            script: {
              kind: disallowed.kind,
              type: disallowed.type || null,
              reason: disallowed.reason,
              offset: disallowed.start,
            },
          });
        }
      }

      if (JAVASCRIPT_URL.test(html)) {
        issues.push({
          level: 'error',
          code: 'SDSPA_JAVASCRIPT_URL_REJECTED',
          page: page.id,
        });
      }
    }

    return deepFreeze({
      ok: !issues.some(
        (item) => item.level === 'error',
      ),

      issues,
    });
  }
}

export default SdspaSecurityScanner;
