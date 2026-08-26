'use strict';

// import { SdspaSecurityError } from '../core/errors.js';

// const DANGEROUS_SCHEME = /^(?:javascript|data|vbscript|file|filesystem|blob):/i;
// const INLINE_SCRIPT = /<script\b(?![^>]*\btype\s*=\s*["']application\/(?:json|ld\+json)["'])[^>]*>([\s\S]*?)<\/script>/i;

import { SdspaSecurityError } from '../core/errors.js';
import {
  DEFAULT_INERT_SCRIPT_TYPES,
  findDisallowedScriptElement,
} from './SdspaScriptClassifier.js';

const DANGEROUS_SCHEME =
  /^(?:javascript|data|vbscript|file|filesystem|blob):/i;

export class SdspaSecurityPolicy {
  constructor(options = {}) {
    this.sameOrigin = options.sameOrigin !== false;
    this.allowedOrigins = new Set((options.allowedOrigins || []).map(String));
    this.allowedRedirectOrigins = new Set((options.allowedRedirectOrigins || []).map(String));
    this.allowedModulePrefixes = options.allowedModulePrefixes || ['#', '/assets/js/', './', '../'];
    this.assetAllowedOrigins = new Set((options.assetAllowedOrigins || options.allowedOrigins || []).map(String));
    // this.rejectInlineScripts = options.rejectInlineScripts !== false;
    // this.requireNonceForScripts = options.requireNonceForScripts === true;
    // this.failOnCrossOrigin = options.failOnCrossOrigin === true;

        this.rejectInlineScripts =
      options.rejectInlineScripts !== false;

    this.requireNonceForScripts =
      options.requireNonceForScripts === true;

    this.failOnCrossOrigin =
      options.failOnCrossOrigin === true;

    this.allowedInertScriptTypes =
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
      ]);
    
  }

  assertPage(page, options = {}) {
    const base = options.base || 'http://rawnode.local/';
    this.assertUrl(page.url, base, { kind: 'page' });
    if (page.redirect) this.assertRedirect(page.redirect, base);
    for (const asset of page.assets || []) this.assertAsset(asset, base);
    for (const module of page.modules || []) this.assertModule(module, base);
    // if (this.rejectInlineScripts && INLINE_SCRIPT.test(String(page.html || ''))) {
    //   throw new SdspaSecurityError('Inline executable scripts are not allowed in SDSPA page HTML.', { code: 'SDSPA_INLINE_SCRIPT_REJECTED' });
    // }
        if (this.rejectInlineScripts) {
      const disallowed =
        findDisallowedScriptElement(
          page.html,
          {
            allowedInertScriptTypes:
              this.allowedInertScriptTypes,
          },
        );

      if (disallowed) {
        throw new SdspaSecurityError(
          'Inline executable scripts are not allowed in SDSPA page HTML.',
          {
            code: 'SDSPA_INLINE_SCRIPT_REJECTED',

            details: {
              kind: disallowed.kind,
              type: disallowed.type || null,
              reason: disallowed.reason,
              offset: disallowed.start,
              closed: disallowed.closed,
            },
          },
        );
      }
    }
    return true;
  }

  // assertUrl(value, base, options = {}) {
  //   const text = String(value || '');
  //   if (!text || DANGEROUS_SCHEME.test(text.replace(/[\u0000-\u0020]+/g, ''))) throw new SdspaSecurityError(`Unsafe SDSPA ${options.kind || 'URL'} was rejected.`, { code: 'SDSPA_URL_REJECTED' });
  //   const url = new URL(text, base || 'http://rawnode.local/');
  //   const origin = new URL(base || 'http://rawnode.local/').origin;
  //   if (this.sameOrigin && url.origin !== origin && !this.allowedOrigins.has(url.origin)) {
  //     if (this.failOnCrossOrigin || options.kind === 'page') throw new SdspaSecurityError(`Cross-origin SDSPA ${options.kind || 'URL'} '${url.href}' was rejected.`, { code: 'SDSPA_CROSS_ORIGIN_REJECTED' });
  //   }
  //   return url;
  // }


    assertUrl(value, base, options = {}) {
    const text = String(value || '');

    if (
      !text
      || DANGEROUS_SCHEME.test(
        text.replace(/[\u0000-\u0020]+/g, ''),
      )
    ) {
      throw new SdspaSecurityError(
        `Unsafe SDSPA ${options.kind || 'URL'} was rejected.`,
        {
          code: 'SDSPA_URL_REJECTED',
        },
      );
    }

    const url = new URL(
      text,
      base || 'http://rawnode.local/',
    );

    const origin = new URL(
      base || 'http://rawnode.local/',
    ).origin;

    /*
     * Callers may provide a narrower trust set.
     *
     * Page and module URLs use this.allowedOrigins.
     * Asset URLs use this.assetAllowedOrigins.
     */
    const allowedOrigins =
      options.allowedOrigins instanceof Set
        ? options.allowedOrigins
        : this.allowedOrigins;

    if (
      this.sameOrigin
      && url.origin !== origin
      && !allowedOrigins.has(url.origin)
      && options.allowCrossOrigin !== true
    ) {
      if (
        this.failOnCrossOrigin
        || options.kind === 'page'
      ) {
        throw new SdspaSecurityError(
          `Cross-origin SDSPA ${options.kind || 'URL'} '${url.href}' was rejected.`,
          {
            code: 'SDSPA_CROSS_ORIGIN_REJECTED',
          },
        );
      }
    }

    return url;
  }

  assertRedirect(redirect, base) {
    const target = typeof redirect === 'string' ? redirect : redirect?.url;
    const url = new URL(String(target || ''), base || 'http://rawnode.local/');
    const origin = new URL(base || 'http://rawnode.local/').origin;
    if (url.origin !== origin && !this.allowedRedirectOrigins.has(url.origin)) throw new SdspaSecurityError(`Cross-origin SDSPA redirect '${url.href}' was rejected.`, { code: 'SDSPA_REDIRECT_REJECTED' });
    return true;
  }

  // assertAsset(asset, base) {
  //   if (asset.content != null && asset.type === 'script') throw new SdspaSecurityError(`Inline script asset '${asset.id}' was rejected.`, { code: 'SDSPA_INLINE_SCRIPT_ASSET_REJECTED' });
  //   if (!asset.url) return true;
  //   const url = this.assertUrl(asset.url, base, { kind: 'asset' });
  //   const origin = new URL(base || 'http://rawnode.local/').origin;
  //   if (url.origin !== origin && !this.assetAllowedOrigins.has(url.origin) && asset.crossorigin !== 'anonymous') throw new SdspaSecurityError(`Cross-origin SDSPA asset '${url.href}' was rejected.`, { code: 'SDSPA_ASSET_ORIGIN_REJECTED' });
  //   if (this.requireNonceForScripts && asset.type === 'script' && !asset.nonce) throw new SdspaSecurityError(`Script asset '${asset.id}' requires a CSP nonce.`, { code: 'SDSPA_SCRIPT_NONCE_REQUIRED' });
  //   return true;
  // }


    assertAsset(asset, base) {
    if (
      asset.content != null
      && asset.type === 'script'
    ) {
      throw new SdspaSecurityError(
        `Inline script asset '${asset.id}' was rejected.`,
        {
          code: 'SDSPA_INLINE_SCRIPT_ASSET_REJECTED',
        },
      );
    }

    if (!asset.url) return true;

    /*
     * In HTML, each of these represents anonymous CORS:
     *
     * crossorigin
     * crossorigin=""
     * crossorigin="anonymous"
     */
    const anonymousCrossOrigin =
      asset.crossorigin === true
      || asset.crossorigin === ''
      || String(asset.crossorigin || '')
        .toLowerCase() === 'anonymous';

    const url = this.assertUrl(
      asset.url,
      base,
      {
        kind: 'asset',

        /*
         * Assets have their own trust boundary. Do not widen
         * page or module origin authority.
         */
        allowedOrigins:
          this.assetAllowedOrigins,

        /*
         * Preserve the existing anonymous-CORS contract even
         * when failOnCrossOrigin is enabled.
         */
        allowCrossOrigin:
          anonymousCrossOrigin,
      },
    );

    const origin = new URL(
      base || 'http://rawnode.local/',
    ).origin;

    if (
      url.origin !== origin
      && !this.assetAllowedOrigins.has(url.origin)
      && !anonymousCrossOrigin
    ) {
      throw new SdspaSecurityError(
        `Cross-origin SDSPA asset '${url.href}' was rejected.`,
        {
          code: 'SDSPA_ASSET_ORIGIN_REJECTED',
        },
      );
    }

    if (
      this.requireNonceForScripts
      && asset.type === 'script'
      && !asset.nonce
    ) {
      throw new SdspaSecurityError(
        `Script asset '${asset.id}' requires a CSP nonce.`,
        {
          code: 'SDSPA_SCRIPT_NONCE_REQUIRED',
        },
      );
    }

    return true;
  }

    assertModule(module, base) {
    const specifier = String(
      module.specifier
      || module.url
      || '',
    ).trim();

    if (!specifier) {
      throw new SdspaSecurityError(
        'SDSPA page module has no specifier.',
        {
          code:
            'SDSPA_MODULE_SPECIFIER_REQUIRED',
        },
      );
    }

    /*
     * A compiled module specifier must never contain unresolved RNV
     * interpolation. Reject it on the server rather than allowing the
     * browser to fail module activation and enter hard-navigation fallback.
     */
    if (
      specifier.includes('{{')
      || specifier.includes('}}')
      || specifier.includes('{!!')
      || specifier.includes('!!}')
    ) {
      throw new SdspaSecurityError(
        `SDSPA module specifier '${specifier}' contains unresolved view syntax.`,
        {
          code:
            'SDSPA_MODULE_SPECIFIER_UNRESOLVED_VIEW',

          details: {
            specifier,
          },
        },
      );
    }

    if (
      /^[A-Za-z][A-Za-z0-9+.-]*:/
        .test(specifier)
    ) {
      const url =
        this.assertUrl(
          specifier,
          base,
          {
            kind:
              'module',
          },
        );

      const origin =
        new URL(
          base
          || 'http://rawnode.local/',
        ).origin;

      if (
        url.origin !== origin
        && !this.allowedOrigins.has(
          url.origin,
        )
      ) {
        throw new SdspaSecurityError(
          `Cross-origin SDSPA module '${url.href}' was rejected.`,
          {
            code:
              'SDSPA_MODULE_ORIGIN_REJECTED',
          },
        );
      }

      return true;
    }

    if (
      !this.allowedModulePrefixes.some(
        (prefix) => (
          specifier.startsWith(prefix)
        ),
      )
    ) {
      throw new SdspaSecurityError(
        `SDSPA module specifier '${specifier}' is outside allowed prefixes.`,
        {
          code:
            'SDSPA_MODULE_SPECIFIER_REJECTED',
        },
      );
    }

    return true;
  }

  // assertModule(module, base) {
  //   const specifier = String(module.specifier || module.url || '');
  //   if (!specifier) throw new SdspaSecurityError('SDSPA page module has no specifier.', { code: 'SDSPA_MODULE_SPECIFIER_REQUIRED' });
  //   if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier)) {
  //     const url = this.assertUrl(specifier, base, { kind: 'module' });
  //     const origin = new URL(base || 'http://rawnode.local/').origin;
  //     if (url.origin !== origin && !this.allowedOrigins.has(url.origin)) {
  //       throw new SdspaSecurityError(`Cross-origin SDSPA module '${url.href}' was rejected.`, { code: 'SDSPA_MODULE_ORIGIN_REJECTED' });
  //     }
  //     return true;
  //   }
  //   if (!this.allowedModulePrefixes.some((prefix) => specifier.startsWith(prefix))) throw new SdspaSecurityError(`SDSPA module specifier '${specifier}' is outside allowed prefixes.`, { code: 'SDSPA_MODULE_SPECIFIER_REJECTED' });
  //   return true;
  // }
}


export default SdspaSecurityPolicy;
