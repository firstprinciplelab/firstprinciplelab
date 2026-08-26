'use strict';

import { normalizeVfsPath } from './utils/path.js';
import { badRequest } from './errors.js';

const SCHEME = /^[a-z][a-z0-9+.-]*$/;
const MOUNT = /^[a-zA-Z0-9._-]+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export function parseURI(uri, options = {}) {
  if (typeof uri !== 'string' || !uri.trim()) throw badRequest('Filesystem URI must be a non-empty string');
  const raw = String(uri);
  if (raw !== raw.trim()) throw badRequest('Filesystem URI must not contain surrounding whitespace');
  if (CONTROL.test(raw)) throw badRequest('Filesystem URI contains control characters');
  const maxUriBytes = Math.max(64, Number(options.maxUriBytes || 8192));
  if (Buffer.byteLength(raw) > maxUriBytes) throw badRequest(`Filesystem URI exceeds ${maxUriBytes} bytes`);
  detectEncodedTraversal(raw);

  let url;
  try { url = new URL(raw); }
  catch (error) { throw badRequest(`Invalid filesystem URI '${safeUri(raw)}'`, { cause: error }); }

  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  const mount = decodeComponent(url.hostname || '', 'mount');
  if (!SCHEME.test(scheme)) throw badRequest(`Invalid filesystem URI '${safeUri(raw)}': invalid scheme`);
  if (!mount) throw badRequest(`Invalid filesystem URI '${safeUri(raw)}': missing mount`);
  if (!MOUNT.test(mount) || Buffer.byteLength(mount) > 128) throw badRequest(`Invalid filesystem URI '${safeUri(raw)}': invalid mount`);
  const pathname = decodeComponent(url.pathname || '/', 'path');
  return {
    scheme,
    mount,
    path: normalizeVfsPath(pathname, options),
    raw,
    query: url.searchParams,
  };
}

export function buildURI({ scheme, mount, path = '/' }) {
  const normalizedScheme = String(scheme || '').toLowerCase();
  const normalizedMount = String(mount || '');
  if (!SCHEME.test(normalizedScheme)) throw badRequest('Invalid filesystem URI scheme');
  if (!MOUNT.test(normalizedMount)) throw badRequest('Invalid filesystem URI mount');
  return `${normalizedScheme}://${normalizedMount}${normalizeVfsPath(path)}`;
}

export function uriResource(parsed) { return `${parsed.scheme}://${parsed.mount}${parsed.path}`; }

function detectEncodedTraversal(raw) {
  const withoutQuery = raw.split(/[?#]/, 1)[0];
  let candidate = withoutQuery.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '');
  for (let pass = 0; pass < 4; pass++) {
    candidate = candidate.replace(/\\/g, '/');
    if (/(^|\/)\.\.(?:\/|$)/.test(candidate)) throw badRequest('Path traversal detected in filesystem URI');
    let decoded;
    try { decoded = decodeURIComponent(candidate); }
    catch (error) { throw badRequest('Invalid percent encoding in filesystem URI', { cause: error }); }
    if (decoded === candidate) return;
    candidate = decoded;
  }
  if (/%(?:25)?2e/i.test(candidate)) throw badRequest('Ambiguous encoded path rejected in filesystem URI');
}

function decodeComponent(value, label) {
  try { return decodeURIComponent(value); }
  catch (error) { throw badRequest(`Invalid percent encoding in filesystem URI ${label}`, { cause: error }); }
}
function safeUri(value) {
  const text = String(value);
  const query = text.indexOf('?');
  return query === -1 ? text.slice(0, 512) : `${text.slice(0, query).slice(0, 512)}?[redacted]`;
}
