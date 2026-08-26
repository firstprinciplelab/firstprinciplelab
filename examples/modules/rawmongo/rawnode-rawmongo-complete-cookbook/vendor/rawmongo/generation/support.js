'use strict';

import path from 'node:path';

const IRREGULAR_PLURALS = Object.freeze({
  analysis: 'analyses',
  child: 'children',
  criterion: 'criteria',
  foot: 'feet',
  goose: 'geese',
  man: 'men',
  mouse: 'mice',
  person: 'people',
  tooth: 'teeth',
  woman: 'women',
});

export function optionValue(source = {}, ...names) {
  for (const name of names.flat(Infinity)) {
    if (name == null) continue;
    const direct = source[name];
    if (direct !== undefined) return direct;
    const normalized = String(name).replace(/^--?/, '');
    if (source[normalized] !== undefined) return source[normalized];
    const camel = normalized.replace(/-([a-z0-9])/g, (_match, char) => char.toUpperCase());
    if (source[camel] !== undefined) return source[camel];
    const kebab = normalized.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
    if (source[kebab] !== undefined) return source[kebab];
  }
  return undefined;
}

export function booleanOption(source = {}, names, fallback = false) {
  const value = optionValue(source, ...(Array.isArray(names) ? names : [names]));
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === false) return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off', 'disabled', 'disable'].includes(normalized)) return false;
  return fallback;
}

export function integerOption(source = {}, names, fallback, limits = {}) {
  const value = Number(optionValue(source, ...(Array.isArray(names) ? names : [names])));
  const min = limits.min ?? Number.MIN_SAFE_INTEGER;
  const max = limits.max ?? Number.MAX_SAFE_INTEGER;
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}

export function resolveProjectRoot(source = null, options = {}) {
  const candidates = [
    options.root,
    optionValue(options, 'projectRoot', 'project-root', 'basePath', 'base-path'),
    source?.rootPath,
    source?.basePath,
    source?.root,
    safeResolve(source, 'path.base'),
    safeResolve(source, 'app.path'),
    process.cwd(),
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate.trim()) continue;
    return path.resolve(candidate);
  }
  return path.resolve(process.cwd());
}

export function safeResolve(source, key, fallback = null) {
  for (const target of [source, source?.container]) {
    try {
      if (typeof target?.resolve === 'function') {
        const value = target.resolve(key);
        if (value !== undefined && value !== null) return value;
      }
    } catch {}
  }
  return fallback;
}

export function normalizePathSegment(value, fallback = '') {
  const normalized = String(value ?? fallback)
    .normalize('NFKC')
    .replace(/\0/g, '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .trim();
  if (!normalized || normalized === '.' || normalized === '..') return String(fallback || '');
  if (normalized.split('/').some((segment) => segment === '..' || segment === '.')) {
    const error = new Error(`Path segment escapes its configured directory: ${value}`);
    error.code = 'RAWMONGO_GENERATION_PATH_INVALID';
    throw error;
  }
  return normalized;
}

export function snakeCase(value, fallback = 'unnamed') {
  const normalized = String(value ?? '')
    .normalize('NFKC')
    .replace(/\.m?js$/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .toLowerCase();
  return normalized || fallback;
}

export function pascalCase(value, fallback = 'Unnamed') {
  const parts = snakeCase(value, '').split('_').filter(Boolean);
  let output = parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
  if (!output) output = fallback;
  if (/^[0-9]/.test(output)) output = `M${output}`;
  return output;
}

export function singularize(value) {
  const word = snakeCase(value);
  const parts = word.split('_');
  const tail = parts.pop() || word;
  const irregular = Object.entries(IRREGULAR_PLURALS).find(([, plural]) => plural === tail)?.[0];
  if (irregular) parts.push(irregular);
  else if (/ies$/i.test(tail) && tail.length > 3) parts.push(`${tail.slice(0, -3)}y`);
  else if (/(ches|shes|xes|zes|sses)$/i.test(tail)) parts.push(tail.slice(0, -2));
  else if (/s$/i.test(tail) && !/ss$/i.test(tail)) parts.push(tail.slice(0, -1));
  else parts.push(tail);
  return parts.join('_');
}

export function pluralize(value) {
  const word = snakeCase(value);
  const parts = word.split('_');
  const tail = parts.pop() || word;
  if (Object.prototype.hasOwnProperty.call(IRREGULAR_PLURALS, tail)) parts.push(IRREGULAR_PLURALS[tail]);
  else if (/[^aeiou]y$/i.test(tail)) parts.push(`${tail.slice(0, -1)}ies`);
  else if (/(s|x|z|ch|sh)$/i.test(tail)) parts.push(`${tail}es`);
  else if (tail.endsWith('s')) parts.push(tail);
  else parts.push(`${tail}s`);
  return parts.join('_');
}

export function collectionNameFromModel(value) {
  return pluralize(singularize(snakeCase(value)));
}

export function assertCollectionName(value, options = {}) {
  const collection = String(value || '').normalize('NFKC').trim();
  if (!collection) throw generationError('A MongoDB collection name is required.', 'RAWMONGO_COLLECTION_REQUIRED');
  if (collection.includes('\0')) throw generationError('MongoDB collection names cannot contain null bytes.', 'RAWMONGO_COLLECTION_INVALID');
  if (Buffer.byteLength(collection) > (options.maxBytes || 120)) {
    throw generationError(`MongoDB collection name exceeds ${options.maxBytes || 120} bytes.`, 'RAWMONGO_COLLECTION_INVALID');
  }
  if (collection.includes('$')) throw generationError('MongoDB collection names cannot contain "$".', 'RAWMONGO_COLLECTION_INVALID');
  if (collection.startsWith('system.') && options.allowSystem !== true) {
    throw generationError('RawMongo schema tooling will not target system.* collections.', 'RAWMONGO_COLLECTION_RESERVED');
  }
  return collection;
}

export function generationError(message, code = 'RAWMONGO_GENERATION_ERROR', details = {}) {
  const error = new Error(message);
  error.name = 'RawMongoGenerationError';
  error.code = code;
  error.details = Object.freeze({ ...details });
  return error;
}

export function inside(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function relativeUnix(root, candidate) {
  return path.relative(path.resolve(root), path.resolve(candidate)).split(path.sep).join('/');
}

export function stableClone(value, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (value instanceof Date) return value.toISOString();
  if (value instanceof RegExp) return value.toString();
  if (Array.isArray(value)) return value.map((entry) => stableClone(entry, seen));
  const output = {};
  for (const key of Object.keys(value).sort()) output[key] = stableClone(value[key], seen);
  return output;
}
