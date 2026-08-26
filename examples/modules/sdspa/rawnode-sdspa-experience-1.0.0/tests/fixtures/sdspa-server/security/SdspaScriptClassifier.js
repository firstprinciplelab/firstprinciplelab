'use strict';

/**
 * Script types explicitly approved as inert data blocks.
 *
 * These elements are not executed by the browser. They may be used for
 * structured state, JSON-LD, or source-code payloads such as <docs-code>.
 */
export const DEFAULT_INERT_SCRIPT_TYPES = Object.freeze([
  'application/json',
  'application/ld+json',
  'text/plain',
]);

/**
 * Script types that are executable or otherwise behavior-affecting.
 *
 * importmap and speculationrules are not ordinary JavaScript bodies, but they
 * still alter browser behavior and must not be accepted inside SDSPA page HTML.
 */
const ACTIVE_SCRIPT_TYPES = new Set([
  '',
  'module',
  'importmap',
  'speculationrules',

  'text/javascript',
  'application/javascript',

  'text/ecmascript',
  'application/ecmascript',

  'application/x-javascript',
  'text/x-javascript',

  'text/jscript',
  'text/livescript',
  'text/vbscript',
]);

export function normalizeScriptType(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .split(';', 1)[0]
    .trim();
}

function normalizeAllowedTypes(values) {
  const source = values instanceof Set
    ? [...values]
    : Array.isArray(values)
      ? values
      : DEFAULT_INERT_SCRIPT_TYPES;

  return new Set(
    source
      .map(normalizeScriptType)
      .filter(Boolean),
  );
}

/**
 * Parse attributes from one complete <script ...> opening tag.
 *
 * This is intentionally a bounded HTML-tag parser rather than a single
 * security regex. It understands quoted and unquoted values and preserves the
 * browser's first-duplicate-attribute behavior.
 */
function parseOpeningTagAttributes(tag) {
  const attributes = new Map();

  let index = tag.search(/\s/);

  if (index === -1) {
    return attributes;
  }

  while (index < tag.length) {
    while (
      index < tag.length
      && /[\s/>]/.test(tag[index])
    ) {
      index += 1;
    }

    if (
      index >= tag.length
      || tag[index] === '>'
    ) {
      break;
    }

    const nameStart = index;

    while (
      index < tag.length
      && !/[\s=/>]/.test(tag[index])
    ) {
      index += 1;
    }

    const name = tag
      .slice(nameStart, index)
      .toLowerCase();

    if (!name) {
      index += 1;
      continue;
    }

    while (
      index < tag.length
      && /\s/.test(tag[index])
    ) {
      index += 1;
    }

    let value = '';

    if (tag[index] === '=') {
      index += 1;

      while (
        index < tag.length
        && /\s/.test(tag[index])
      ) {
        index += 1;
      }

      const quote =
        tag[index] === '"'
        || tag[index] === "'"
          ? tag[index++]
          : null;

      const valueStart = index;

      if (quote) {
        while (
          index < tag.length
          && tag[index] !== quote
        ) {
          index += 1;
        }

        value = tag.slice(valueStart, index);

        if (tag[index] === quote) {
          index += 1;
        }
      } else {
        while (
          index < tag.length
          && !/[\s>]/.test(tag[index])
        ) {
          index += 1;
        }

        value = tag.slice(valueStart, index);
      }
    }

    // HTML parsers retain the first duplicate attribute.
    if (!attributes.has(name)) {
      attributes.set(name, value);
    }
  }

  return attributes;
}

function findTagEnd(source, start) {
  let quote = null;

  for (
    let index = start;
    index < source.length;
    index += 1
  ) {
    const character = source[index];

    if (quote) {
      if (character === quote) {
        quote = null;
      }

      continue;
    }

    if (
      character === '"'
      || character === "'"
    ) {
      quote = character;
      continue;
    }

    if (character === '>') {
      return index;
    }
  }

  return -1;
}

function isInsideHtmlComment(source, index) {
  const start = source.lastIndexOf(
    '<!--',
    index,
  );

  if (start === -1) {
    return false;
  }

  const end = source.lastIndexOf(
    '-->',
    index,
  );

  return end < start;
}

function findCommentEnd(source, from) {
  const end = source.indexOf(
    '-->',
    from,
  );

  return end === -1
    ? source.length
    : end + 3;
}

function findClosingScript(
  source,
  lowercaseSource,
  from,
) {
  let cursor = from;

  while (cursor < source.length) {
    const start = lowercaseSource.indexOf(
      '</script',
      cursor,
    );

    if (start === -1) {
      return null;
    }

    const boundary =
      lowercaseSource[start + 8];

    if (
      boundary === undefined
      || /[\s>]/.test(boundary)
    ) {
      const end = findTagEnd(
        source,
        start + 2,
      );

      return {
        start,
        end:
          end === -1
            ? source.length
            : end + 1,

        closed: end !== -1,
      };
    }

    cursor = start + 8;
  }

  return null;
}

export function classifyScriptOpeningTag(
  openingTag,
  options = {},
) {
  const attributes =
    parseOpeningTagAttributes(openingTag);

  const type = normalizeScriptType(
    attributes.get('type'),
  );

  const allowedInertTypes =
    normalizeAllowedTypes(
      options.allowedInertScriptTypes,
    );

  /*
   * A src-bearing script belongs in the SDSPA asset/module contract, not
   * directly inside page HTML—even when its type attribute appears inert.
   */
  if (attributes.has('src')) {
    return Object.freeze({
      allowed: false,
      kind: 'external',
      type,
      reason: 'script-src-in-page-html',
    });
  }

  /*
   * The obsolete language attribute could activate script behavior in legacy
   * user agents. Fail closed whenever it is present.
   */
  if (attributes.has('language')) {
    return Object.freeze({
      allowed: false,
      kind: 'executable',
      type,
      reason: 'legacy-language-attribute',
    });
  }

  if (allowedInertTypes.has(type)) {
    return Object.freeze({
      allowed: true,
      kind: 'inert-data',
      type,
      reason: 'approved-inert-type',
    });
  }

  if (ACTIVE_SCRIPT_TYPES.has(type)) {
    return Object.freeze({
      allowed: false,
      kind: 'executable',
      type,
      reason: type || 'missing-type',
    });
  }

  /*
   * Unknown script types are currently inert according to HTML semantics, but
   * SDSPA treats them as unapproved rather than silently trusting future or
   * vendor-specific browser behavior.
   */
  return Object.freeze({
    allowed: false,
    kind: 'unapproved',
    type,
    reason: 'unapproved-script-type',
  });
}

/**
 * Inspect real script elements while respecting script raw-text boundaries.
 *
 * Once an approved inert script starts, its content is skipped until the
 * matching closing tag. Therefore a code example containing literal
 * "<script>" text cannot be mistaken for a nested executable element.
 */
export function inspectScriptElements(
  html,
  options = {},
) {
  const source = String(html ?? '');
  const lowercaseSource =
    source.toLowerCase();

  const elements = [];
  const openingPattern =
    /<script(?=[\s/>])/gi;

  let cursor = 0;

  while (cursor < source.length) {
    openingPattern.lastIndex = cursor;

    const openingMatch =
      openingPattern.exec(source);

    if (!openingMatch) {
      break;
    }

    const start = openingMatch.index;

    if (isInsideHtmlComment(source, start)) {
      cursor = findCommentEnd(
        source,
        start,
      );

      continue;
    }

    const openEnd = findTagEnd(
      source,
      openingPattern.lastIndex,
    );

    if (openEnd === -1) {
      elements.push(Object.freeze({
        start,
        end: source.length,
        closed: false,
        allowed: false,
        kind: 'malformed',
        type: '',
        reason: 'unterminated-opening-tag',
      }));

      break;
    }

    const openingTag = source.slice(
      start,
      openEnd + 1,
    );

    const classification =
      classifyScriptOpeningTag(
        openingTag,
        options,
      );

    const closing = findClosingScript(
      source,
      lowercaseSource,
      openEnd + 1,
    );

    const closed =
      closing?.closed === true;

    const descriptor = Object.freeze({
      start,
      end:
        closing?.end
        ?? source.length,

      closed,

      allowed:
        closed
        && classification.allowed,

      kind:
        closed
          ? classification.kind
          : 'malformed',

      type: classification.type,

      reason:
        closed
          ? classification.reason
          : 'unterminated-script-element',
    });

    elements.push(descriptor);

    if (!closed) {
      break;
    }

    /*
     * Skip the script raw-text body. This is essential for docs code examples
     * containing literal script markup.
     */
    cursor = descriptor.end;
  }

  return Object.freeze(elements);
}

export function findDisallowedScriptElement(
  html,
  options = {},
) {
  return inspectScriptElements(
    html,
    options,
  ).find((entry) => !entry.allowed) || null;
}

export function containsDisallowedScriptElement(
  html,
  options = {},
) {
  return Boolean(
    findDisallowedScriptElement(
      html,
      options,
    ),
  );
}

export default Object.freeze({
  DEFAULT_INERT_SCRIPT_TYPES,
  normalizeScriptType,
  classifyScriptOpeningTag,
  inspectScriptElements,
  findDisallowedScriptElement,
  containsDisallowedScriptElement,
});
