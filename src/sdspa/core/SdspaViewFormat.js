'use strict';

import { SdspaConfigurationError } from './errors.js';

export const SDSPA_VIEW_FORMATS = Object.freeze([
  'rnv',
  'markdown',
  'docs',
]);

export const SDSPA_VIEW_FORMAT_ALIASES = Object.freeze({
  rnv: 'rnv',
  view: 'rnv',
  template: 'rnv',
  rawview: 'rnv',
  'rawnode-view': 'rnv',

  md: 'markdown',
  markdown: 'markdown',
  commonmark: 'markdown',
  'markdown-fragment': 'markdown',

  docs: 'docs',
  doc: 'docs',
  documentation: 'docs',
  'docs-markdown': 'docs',
  'markdown-docs': 'docs',

  auto: 'auto',
});

export const SDSPA_VIEW_FORMAT_EXTENSIONS = Object.freeze([
  Object.freeze({ suffix: '.markdown', format: 'markdown', canonicalSuffix: '.md' }),
  Object.freeze({ suffix: '.md', format: 'markdown', canonicalSuffix: '.md' }),
  Object.freeze({ suffix: '.rnv', format: 'rnv', canonicalSuffix: '.rnv' }),
]);

const FORMAT_FIELDS = Object.freeze([
  'format',
  'viewFormat',
  'rendererFormat',
]);

const COMPATIBILITY_FIELDS = Object.freeze([
  'type',
  'extension',
]);

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object || {}, key);
}

function declarationValue(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function aliasKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^\./, '');
}

function unsupported(value, field, allowed = null) {
  return new SdspaConfigurationError(
    `Unsupported SDSPA view format '${String(value)}'.`,
    {
      code: 'SDSPA_VIEW_FORMAT_UNSUPPORTED',
      details: {
        field,
        supplied: value,
        supported: allowed || [...SDSPA_VIEW_FORMATS, 'auto'],
      },
    },
  );
}

/**
 * Normalize an SDSPA view format or accepted alias.
 *
 * @param {*} value
 * @param {object} [options]
 * @param {boolean} [options.allowAuto]
 * @param {boolean} [options.acceptAliases]
 * @param {string|null} [options.fallback]
 * @param {string} [options.field]
 * @returns {string|null}
 */
export function normalizeSdspaViewFormat(value, options = {}) {
  const fallback = options.fallback ?? null;
  const supplied = declarationValue(value);
  if (supplied == null) return fallback;

  const key = aliasKey(supplied);
  const canonical = SDSPA_VIEW_FORMATS.includes(key) || key === 'auto'
    ? key
    : null;
  const normalized = canonical || (
    options.acceptAliases === false
      ? null
      : SDSPA_VIEW_FORMAT_ALIASES[key] || null
  );

  if (!normalized) {
    throw unsupported(value, options.field || 'format');
  }

  if (normalized === 'auto' && options.allowAuto === false) {
    throw unsupported(value, options.field || 'format');
  }

  return normalized;
}

/**
 * Infer a format from an explicit view-name extension without filesystem I/O.
 * No-extension names intentionally remain ambiguous and are never probed from
 * the request hot path.
 *
 * @param {*} viewName
 * @returns {{format:string, extension:string, canonicalView:string}|null}
 */
export function inferSdspaViewFormat(viewName) {
  const raw = String(viewName ?? '').trim();
  if (!raw) return null;

  /*
   * View identities are logical server-side names, not URLs. Strip accidental
   * query/hash suffixes before extension normalization so diagnostics cannot
   * report a malformed canonical view such as `page.md?x.md`.
   */
  const sourceName = raw.split(/[?#]/, 1)[0];
  const lower = sourceName.toLowerCase();

  for (const candidate of SDSPA_VIEW_FORMAT_EXTENSIONS) {
    if (!lower.endsWith(candidate.suffix)) continue;
    const suffixStart = sourceName.length - candidate.suffix.length;
    const canonicalView = candidate.suffix === candidate.canonicalSuffix
      ? sourceName
      : `${sourceName.slice(0, suffixStart)}${candidate.canonicalSuffix}`;

    return Object.freeze({
      format: candidate.format,
      extension: candidate.suffix,
      canonicalView,
    });
  }

  return null;
}

function normalizeCompatibilityDeclaration(field, value, defaults) {
  const supplied = declarationValue(value);
  if (supplied == null || defaults.acceptAliases === false) return null;

  try {
    return normalizeSdspaViewFormat(supplied, {
      allowAuto: true,
      acceptAliases: true,
      field,
    });
  } catch (error) {
    // `type` is intentionally broad in existing route/page contracts. Unknown
    // type values must not be reinterpreted as a view format.
    if (field === 'type') return null;
    throw error;
  }
}

function explicitDeclarations(options = {}, defaults = {}) {
  const declarations = [];

  for (const field of FORMAT_FIELDS) {
    if (!hasOwn(options, field)) continue;
    const value = declarationValue(options[field]);
    if (value == null) continue;
    declarations.push(Object.freeze({
      field,
      raw: value,
      format: normalizeSdspaViewFormat(value, {
        allowAuto: true,
        acceptAliases: defaults.acceptAliases !== false,
        field,
      }),
      compatibility: false,
    }));
  }

  if (options.docs === true) {
    declarations.push(Object.freeze({
      field: 'docs',
      raw: true,
      format: 'docs',
      compatibility: true,
    }));
  }

  if (options.markdown === true) {
    declarations.push(Object.freeze({
      field: 'markdown',
      raw: true,
      format: 'markdown',
      compatibility: true,
    }));
  }

  for (const field of COMPATIBILITY_FIELDS) {
    if (!hasOwn(options, field)) continue;
    const value = declarationValue(options[field]);
    if (value == null) continue;
    const format = normalizeCompatibilityDeclaration(field, value, defaults);
    if (!format) continue;
    declarations.push(Object.freeze({
      field,
      raw: value,
      format,
      compatibility: true,
    }));
  }

  return declarations;
}

function assertNoConflict(declarations, extension, viewName) {
  const concrete = [...new Set(
    declarations
      .map((entry) => entry.format)
      .filter((format) => format && format !== 'auto'),
  )];

  if (concrete.length > 1) {
    throw new SdspaConfigurationError(
      `Conflicting SDSPA view formats were declared: ${concrete.join(', ')}.`,
      {
        code: 'SDSPA_VIEW_FORMAT_CONFLICT',
        details: {
          declarations,
          view: String(viewName || ''),
        },
      },
    );
  }

  // An explicit filename extension is part of the source identity. A route
  // cannot safely declare RNV while naming a Markdown file (or vice versa),
  // even when implicit extension selection is disabled globally.
  if (
    concrete.length === 1
    && extension
    && concrete[0] !== extension.format
  ) {
    throw new SdspaConfigurationError(
      `SDSPA view '${String(viewName)}' declares format '${concrete[0]}' but its extension implies '${extension.format}'.`,
      {
        code: 'SDSPA_VIEW_FORMAT_EXTENSION_MISMATCH',
        details: {
          view: String(viewName || ''),
          declared: concrete[0],
          inferred: extension.format,
          extension: extension.extension,
        },
      },
    );
  }

  return concrete[0] || null;
}

function allowedFormatSet(defaults = {}) {
  const input = defaults.allowedFormats;
  if (input == null || input === false) return null;
  const list = Array.isArray(input) ? input : [input];
  const output = new Set();
  for (const entry of list) {
    output.add(normalizeSdspaViewFormat(entry, {
      allowAuto: false,
      acceptAliases: defaults.acceptAliases !== false,
      field: 'allowedFormats',
    }));
  }
  return output;
}

/**
 * Compile every route-level format declaration into one immutable contract.
 *
 * Precedence:
 *   explicit declaration -> explicit/implicit extension -> configured default.
 *
 * `format: 'auto'` always requests extension inference. Without `auto`, the
 * global inferFromExtension flag controls implicit selection. Contradictory
 * declarations fail before RawNode View is invoked.
 *
 * @param {object} options
 * @param {*} viewName
 * @param {object} [defaults]
 * @returns {Readonly<object>}
 */
export function resolveSdspaViewFormat(options = {}, viewName = '', defaults = {}) {
  const settings = {
    acceptAliases: defaults.acceptAliases !== false,
    inferFromExtension: defaults.inferFromExtension !== false,
    allowedFormats: defaults.allowedFormats ?? SDSPA_VIEW_FORMATS,
    format: defaults.format ?? defaults.defaultFormat ?? defaults.fallback ?? 'rnv',
  };
  const declarations = explicitDeclarations(options, settings);
  const extension = inferSdspaViewFormat(viewName);
  const declared = assertNoConflict(declarations, extension, viewName);
  const autoRequested = declarations.some((entry) => entry.format === 'auto');
  const fallback = normalizeSdspaViewFormat(settings.format, {
    allowAuto: false,
    acceptAliases: settings.acceptAliases,
    fallback: 'rnv',
    field: 'defaultFormat',
  });
  const inferred = extension && (settings.inferFromExtension || autoRequested)
    ? extension
    : null;
  const format = declared || inferred?.format || fallback;
  const allowed = allowedFormatSet(settings);

  if (allowed && !allowed.has(format)) {
    throw new SdspaConfigurationError(
      `SDSPA view format '${format}' is not enabled by view.allowedFormats.`,
      {
        code: 'SDSPA_VIEW_FORMAT_NOT_ALLOWED',
        details: {
          format,
          allowed: [...allowed],
          view: String(viewName || ''),
        },
      },
    );
  }

  const winner = declarations.find((entry) => entry.format === format)
    || declarations.find((entry) => entry.format === 'auto')
    || null;

  return Object.freeze({
    format,
    view: extension?.canonicalView || String(viewName || ''),
    extension: extension?.extension || null,
    source: winner?.field || (inferred ? 'view-extension' : 'default'),
    explicit: Boolean(winner && winner.format !== 'auto'),
    automatic: autoRequested || Boolean(inferred),
    compatibilityAlias: winner?.compatibility === true,
    declarations: Object.freeze(
      declarations.map((entry) => Object.freeze({ ...entry })),
    ),
  });
}

function plainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null ? value : null;
}

/**
 * Resolve renderer options shared by RNV, Markdown and Docs sources.
 * Format-specific options have the highest precedence.
 *
 * @param {object} options
 * @param {string} format
 * @param {object} [defaults]
 * @returns {object}
 */
export function resolveSdspaViewFormatOptions(
  options = {},
  format = 'rnv',
  defaults = {},
) {
  const output = Object.create(null);
  const documentation = format === 'docs';
  const layers = [
    plainObject(defaults.options),
    plainObject(defaults.renderOptions),
    plainObject(defaults.viewOptions),
    plainObject(defaults.formatOptions),

    /* Docs is a specialization of Markdown. Shared Markdown compiler defaults
     * therefore flow into docs pages before docs-specific overrides. */
    ...(documentation
      ? [plainObject(defaults.markdown), plainObject(defaults.markdownOptions)]
      : []),

    plainObject(defaults[format]),
    plainObject(defaults[`${format}Options`]),
    plainObject(options.options),
    plainObject(options.renderOptions),
    plainObject(options.viewOptions),
    plainObject(options.formatOptions),

    ...(documentation
      ? [plainObject(options.markdownOptions)]
      : []),

    plainObject(options[`${format}Options`]),
  ];

  for (const layer of layers) {
    if (layer) Object.assign(output, layer);
  }

  return output;
}

export function isSdspaMarkdownFormat(value) {
  const normalized = normalizeSdspaViewFormat(value, {
    allowAuto: false,
    fallback: null,
  });
  return normalized === 'markdown' || normalized === 'docs';
}

export default resolveSdspaViewFormat;
