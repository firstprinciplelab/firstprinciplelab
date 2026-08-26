'use strict';

import path from 'node:path';
import { badRequest } from '../errors.js';

const WIN_RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const ALTERNATE_SEPARATOR = /[\u2215\u2044\uff0f\u29f8]/;

export function assertNoNullByte(value, label = 'path') {
  if (String(value ?? '').includes('\0')) throw badRequest(`Invalid ${label}: null bytes are not allowed`);
}

export function normalizeVfsPath(input = '/', options = {}) {
  assertNoNullByte(input, 'path');
  let value = String(input || '/');
  validatePortablePath(value, options);
  value = value.normalize(options.unicodeNormalization || 'NFC').replace(/\\/g, '/').trim();
  if (!value) value = '/';
  if (!value.startsWith('/')) value = `/${value}`;
  assertNoTraversal(value, 'path');
  value = path.posix.normalize(value);
  if (!value.startsWith('/')) value = `/${value}`;
  validateSegments(value.split('/').filter(Boolean), options);
  return value;
}

export function normalizeObjectKey(input = '', options = {}) {
  assertNoNullByte(input, 'object key');
  let key = String(input ?? '');
  validatePortablePath(key, options);
  key = key.normalize(options.unicodeNormalization || 'NFC').replace(/\\/g, '/').replace(/^\/+/, '');
  assertNoTraversal(`/${key}`, 'object key');
  key = path.posix.normalize(`/${key}`).slice(1);
  if (key === '.') key = '';
  validateSegments(key.split('/').filter(Boolean), options);
  return key;
}

export function safeJoin(root, unsafePath = '/', options = {}) {
  assertNoNullByte(root, 'root');
  const resolvedRoot = path.resolve(String(root));
  const vfsPath = normalizeVfsPath(unsafePath, options);
  const finalPath = path.resolve(resolvedRoot, `.${vfsPath}`);
  const relative = path.relative(resolvedRoot, finalPath);
  if (relative === '') return finalPath;
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw badRequest('Path traversal detected');
  return finalPath;
}

export function basenameFromUriPath(uriPath = '/') { return path.posix.basename(normalizeVfsPath(uriPath)); }
export function dirnameFromUriPath(uriPath = '/') { return path.posix.dirname(normalizeVfsPath(uriPath)); }
export function joinUriPath(...parts) { return normalizeVfsPath(path.posix.join(...parts.map((part) => String(part ?? '')))); }

function assertNoTraversal(value, label) {
  const segments = String(value).split('/');
  if (segments.some((segment) => segment === '..')) throw badRequest(`Path traversal detected in ${label}`);
}

function validatePortablePath(value, options) {
  if (CONTROL.test(value)) throw badRequest('Invalid path: control characters are not allowed');
  if (ALTERNATE_SEPARATOR.test(value)) throw badRequest('Invalid path: alternate Unicode separators are not allowed');
  const bytes = Buffer.byteLength(value);
  const maximum = Math.max(1, Number(options.maxPathBytes || 4096));
  if (bytes > maximum) throw badRequest(`Invalid path: maximum length is ${maximum} bytes`, { bytes, maximum });
}

function validateSegments(parts, options) {
  const maxDepth = Math.max(1, Number(options.maxDepth || 256));
  if (parts.length > maxDepth) throw badRequest(`Invalid path: maximum depth is ${maxDepth}`);
  const maxSegmentBytes = Math.max(1, Number(options.maxSegmentBytes || 255));
  for (const part of parts) {
    const bytes = Buffer.byteLength(part);
    if (bytes > maxSegmentBytes) throw badRequest(`Invalid path segment: maximum length is ${maxSegmentBytes} bytes`);
    const stem = part.replace(/[. ]+$/g, '').split('.')[0].toUpperCase();
    if (WIN_RESERVED.has(stem)) throw badRequest(`Invalid path segment '${part}'`);
    if (/[. ]$/.test(part)) throw badRequest(`Invalid path segment '${part}': trailing dot/space is not portable`);
    if (/[:*?"<>|]/.test(part)) throw badRequest(`Invalid path segment '${part}'`);
  }
}
