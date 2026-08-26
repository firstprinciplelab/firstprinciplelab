'use strict';

const RESERVED_SEGMENTS = new Set([
  '__proto__', 'prototype', 'constructor', '.', '..', 'node_modules', '.git',
]);

export class FrontendNameError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'FrontendNameError';
    this.code = 'RAWNODE_FRONTEND_INVALID_NAME';
    this.details = details;
  }
}

export function normalizeFrontendName(input, { fallback = null } = {}) {
  const source = String(input ?? fallback ?? '').trim();
  if (!source) throw new FrontendNameError('A frontend artifact name is required.');
  if (source.includes('\\0')) throw new FrontendNameError('Names cannot contain NUL bytes.');
  if (/^[a-zA-Z]:[\\/]/.test(source) || source.startsWith('/') || source.startsWith('\\\\')) {
    throw new FrontendNameError('Absolute paths are not allowed.', { source });
  }

  const rawSegments = source
    .replace(/\\/g, '/')
    .replace(/\.(?:js|mjs|cjs|rnv|json|css)$/i, '')
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);

  if (!rawSegments.length) throw new FrontendNameError('The name does not contain a usable segment.');
  if (rawSegments.length > 24) throw new FrontendNameError('The name contains too many nested segments.');

  const wordsBySegment = rawSegments.map((segment) => {
    if (RESERVED_SEGMENTS.has(segment.toLowerCase())) {
      throw new FrontendNameError(`Reserved path segment: ${segment}`, { segment });
    }
    if (!/^[A-Za-z0-9_$ ._-]+$/.test(segment)) {
      throw new FrontendNameError(`Unsupported characters in name segment: ${segment}`, { segment });
    }
    const words = segment
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/[_.$-]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) throw new FrontendNameError(`Empty name segment: ${segment}`);
    return words;
  });

  const pascalSegment = (words) => words.map(capitalize).join('');
  const kebabSegment = (words) => words.map((word) => word.toLowerCase()).join('-');
  const camelSegment = (words) => {
    const [first = '', ...rest] = words;
    return first.toLowerCase() + rest.map(capitalize).join('');
  };

  const pascalSegments = wordsBySegment.map(pascalSegment);
  const kebabSegments = wordsBySegment.map(kebabSegment);
  const camelSegments = wordsBySegment.map(camelSegment);
  const className = pascalSegments.at(-1);
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(className)) {
    throw new FrontendNameError(`The generated class name is invalid: ${className}`);
  }

  return Object.freeze({
    source,
    segments: Object.freeze([...rawSegments]),
    pascalSegments: Object.freeze(pascalSegments),
    camelSegments: Object.freeze(camelSegments),
    kebabSegments: Object.freeze(kebabSegments),
    namespacePath: kebabSegments.slice(0, -1).join('/'),
    className,
    camelName: camelSegments.at(-1),
    kebabName: kebabSegments.at(-1),
    dottedName: kebabSegments.join('.'),
    pathName: kebabSegments.join('/'),
  });
}

export function safeJoin(root, ...parts) {
  const normalizedRoot = String(root).replace(/\\/g, '/').replace(/\/$/, '');
  const candidate = [normalizedRoot, ...parts]
    .join('/')
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/');
  const rootPrefix = `${normalizedRoot}/`;
  if (candidate !== normalizedRoot && !candidate.startsWith(rootPrefix)) {
    throw new FrontendNameError('Generated path escaped its configured root.', { root, candidate });
  }
  if (candidate.split('/').some((segment) => segment === '..')) {
    throw new FrontendNameError('Generated paths cannot contain parent traversal.', { candidate });
  }
  return candidate;
}

function capitalize(value) {
  const text = String(value || '');
  return text ? text[0].toUpperCase() + text.slice(1).toLowerCase() : '';
}
