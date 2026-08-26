'use strict';

import { deepFreeze, kebab, pascal } from '../support/index.js';
import { SdspaStudioGenerationError } from '../errors/SdspaStudioError.js';

const BLOCKED_SEGMENTS = new Set([
  '.',
  '..',
  '__proto__',
  'prototype',
  'constructor',
  'node_modules',
]);

const DEFAULT_LIMITS = Object.freeze({
  maxDepth: 32,
  maxSegmentBytes: 128,
  maxInputBytes: 2_048,
});

function byteLength(value) {
  return Buffer.byteLength(String(value ?? ''), 'utf8');
}

function generationError(message, code, details = {}) {
  const error = new SdspaStudioGenerationError(message);
  error.code = code;
  error.details = Object.freeze({ ...details });
  return error;
}

function cleanSource(value) {
  const source = String(value ?? '').trim();

  if (!source) {
    throw generationError(
      'A safe SDSPA artifact name is required.',
      'SDSPA_ARTIFACT_NAME_REQUIRED',
    );
  }

  if (/\0|[\r\n]/.test(source)) {
    throw generationError(
      'SDSPA artifact names cannot contain control characters.',
      'SDSPA_ARTIFACT_NAME_CONTROL_CHARACTER',
      { source },
    );
  }

  return source;
}

function normalizeSeparators(source) {
  return source
    .replace(/::+/g, '/')
    .replace(/[.\\]/g, '/');
}

function parseSegments(source, limits) {
  const normalized = normalizeSeparators(source);

  if (
    normalized.startsWith('/')
    || normalized.endsWith('/')
    || normalized.includes('//')
    || /^[A-Za-z]:\//.test(normalized)
  ) {
    throw generationError(
      `Invalid recursive SDSPA artifact name [${source}].`,
      'SDSPA_ARTIFACT_NAMESPACE_INVALID',
      { source, normalized },
    );
  }

  const rawSegments = normalized.split('/');

  if (rawSegments.length > limits.maxDepth) {
    throw generationError(
      `SDSPA artifact namespace depth exceeds ${limits.maxDepth}.`,
      'SDSPA_ARTIFACT_NAMESPACE_DEPTH_EXCEEDED',
      { source, depth: rawSegments.length, maximum: limits.maxDepth },
    );
  }

  return rawSegments.map((raw, index) => {
    const value = raw.trim();
    const lower = value.toLowerCase();

    if (!value || BLOCKED_SEGMENTS.has(lower)) {
      throw generationError(
        `Unsafe SDSPA artifact namespace segment [${raw}].`,
        'SDSPA_ARTIFACT_NAMESPACE_SEGMENT_UNSAFE',
        { source, segment: raw, index },
      );
    }

    if (byteLength(value) > limits.maxSegmentBytes) {
      throw generationError(
        `SDSPA artifact namespace segment exceeds ${limits.maxSegmentBytes} bytes.`,
        'SDSPA_ARTIFACT_NAMESPACE_SEGMENT_TOO_LARGE',
        { source, segment: value, index, maximum: limits.maxSegmentBytes },
      );
    }

    const pascalValue = pascal(value);
    const kebabValue = kebab(value);

    if (!pascalValue || !kebabValue) {
      throw generationError(
        `SDSPA artifact namespace segment [${value}] cannot be normalized safely.`,
        'SDSPA_ARTIFACT_NAMESPACE_SEGMENT_INVALID',
        { source, segment: value, index },
      );
    }

    return Object.freeze({
      source: value,
      pascal: pascalValue,
      kebab: kebabValue,
    });
  });
}

/**
 * Canonical namespace-aware representation of an SDSPA generator name.
 *
 * Accepted equivalent forms:
 *
 *   RawMongo/Admin/QuickStart
 *   RawMongo.Admin.QuickStart
 *   RawMongo\\Admin\\QuickStart
 *   RawMongo::Admin::QuickStart
 *
 * Simple names remain byte-for-byte compatible with the previous generator.
 */
export class SdspaArtifactPath {
  constructor(name, options = {}) {
    const limits = {
      ...DEFAULT_LIMITS,
      ...(options.limits || {}),
    };

    const suppliedName = cleanSource(name);
    const suppliedNamespace = options.namespace == null
      ? ''
      : cleanSource(options.namespace);
    const combined = suppliedNamespace
      ? `${suppliedNamespace}/${suppliedName}`
      : suppliedName;

    if (byteLength(combined) > limits.maxInputBytes) {
      throw generationError(
        `SDSPA artifact name exceeds ${limits.maxInputBytes} bytes.`,
        'SDSPA_ARTIFACT_NAME_TOO_LARGE',
        { maximum: limits.maxInputBytes },
      );
    }

    const parsed = parseSegments(combined, limits);
    const flat = options.flat === true;
    const segments = flat
      ? [Object.freeze({
          source: combined,
          pascal: pascal(combined),
          kebab: kebab(combined),
        })]
      : parsed;

    const pascalSegments = segments.map((entry) => entry.pascal);
    const kebabSegments = segments.map((entry) => entry.kebab);
    const namespacePascalSegments = pascalSegments.slice(0, -1);
    const namespaceKebabSegments = kebabSegments.slice(0, -1);
    const leafPascal = pascalSegments.at(-1);
    const leafKebab = kebabSegments.at(-1);

    this.source = suppliedName;
    this.namespaceSource = suppliedNamespace || null;
    this.combined = combined;
    this.flat = flat;
    this.recursive = !flat;
    this.nested = segments.length > 1;
    this.depth = segments.length;

    this.segments = Object.freeze(segments);
    this.pascalSegments = Object.freeze(pascalSegments);
    this.kebabSegments = Object.freeze(kebabSegments);
    this.namespacePascalSegments = Object.freeze(namespacePascalSegments);
    this.namespaceKebabSegments = Object.freeze(namespaceKebabSegments);

    this.leafPascal = leafPascal;
    this.leafKebab = leafKebab;
    this.qualifiedPascal = pascalSegments.join('');
    this.qualifiedKebab = kebabSegments.join('-');

    this.namespacePascalPath = namespacePascalSegments.join('/');
    this.namespaceKebabPath = namespaceKebabSegments.join('/');
    this.namespaceId = namespaceKebabSegments.join('.');

    this.pascalPath = pascalSegments.join('/');
    this.kebabPath = kebabSegments.join('/');
    this.id = kebabSegments.join('.');
    this.routePath = `/${this.kebabPath}`;
    this.viewPath = this.id;

    this.title = leafPascal
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
      .trim();

    Object.freeze(this);
  }

  /** Join a file name beneath the PascalCase namespace directory. */
  pascalFile(fileName) {
    return this.namespacePascalPath
      ? `${this.namespacePascalPath}/${fileName}`
      : String(fileName);
  }

  /** Join a file name beneath the complete PascalCase artifact path. */
  pascalChild(fileName) {
    return `${this.pascalPath}/${fileName}`;
  }

  /** Join a file name beneath the kebab-case namespace directory. */
  kebabFile(fileName) {
    return this.namespaceKebabPath
      ? `${this.namespaceKebabPath}/${fileName}`
      : String(fileName);
  }

  /** Join a file name beneath the complete kebab-case artifact path. */
  kebabChild(fileName) {
    return `${this.kebabPath}/${fileName}`;
  }

  toJSON() {
    return deepFreeze({
      source: this.source,
      namespaceSource: this.namespaceSource,
      combined: this.combined,
      flat: this.flat,
      recursive: this.recursive,
      nested: this.nested,
      depth: this.depth,
      segments: this.segments,
      pascalSegments: this.pascalSegments,
      kebabSegments: this.kebabSegments,
      namespacePascalPath: this.namespacePascalPath,
      namespaceKebabPath: this.namespaceKebabPath,
      namespaceId: this.namespaceId,
      leafPascal: this.leafPascal,
      leafKebab: this.leafKebab,
      qualifiedPascal: this.qualifiedPascal,
      qualifiedKebab: this.qualifiedKebab,
      pascalPath: this.pascalPath,
      kebabPath: this.kebabPath,
      id: this.id,
      routePath: this.routePath,
      viewPath: this.viewPath,
      title: this.title,
    });
  }

  static from(name, options = {}) {
    return name instanceof this
      ? name
      : new this(name, options);
  }
}

export function resolveSdspaArtifactPath(name, options = {}) {
  return SdspaArtifactPath.from(name, options);
}

export const SDSPA_ARTIFACT_PATH_LIMITS = DEFAULT_LIMITS;
export default SdspaArtifactPath;
