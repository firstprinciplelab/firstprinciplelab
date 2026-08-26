'use strict';

import { badRequest, tooLarge } from '../errors.js';

const UNSAFE_DECLARATION = /<!\s*(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i;
const TAG_PATTERN = /<\/?([A-Za-z_][A-Za-z0-9_.:-]*)(?:\s[^<>]*?)?\s*\/?>/g;

export function assertSafeXml(xml, options = {}) {
  const value = String(xml ?? '');
  const maxBytes = Math.max(1024, Number(options.maxBytes) || 2 * 1024 * 1024);
  const bytes = Buffer.byteLength(value);
  if (bytes > maxBytes) throw tooLarge(`XML payload exceeded maxBytes=${maxBytes}`, { bytes, maxBytes });
  if (UNSAFE_DECLARATION.test(value)) {
    throw badRequest('Unsafe XML declarations are not allowed.', { code: 'RNFS_XML_DECLARATION_DENIED' });
  }

  const maxTags = Math.max(1, Number(options.maxTags) || 100_000);
  const maxDepth = Math.max(1, Number(options.maxDepth) || 64);
  let tags = 0;
  let depth = 0;
  let match;
  TAG_PATTERN.lastIndex = 0;
  while ((match = TAG_PATTERN.exec(value))) {
    tags++;
    if (tags > maxTags) throw tooLarge('XML tag count exceeded the configured limit.', { maxTags });
    const token = match[0];
    if (/^<\//.test(token)) depth = Math.max(0, depth - 1);
    else if (!/\/\s*>$/.test(token) && !/^<\?/.test(token)) {
      depth++;
      if (depth > maxDepth) throw badRequest('XML nesting depth exceeded the configured limit.', { maxDepth });
    }
  }
  return { bytes, tags, maxDepthObserved: depth };
}

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function decodeXml(value) {
  return String(value ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => safeCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, decimal) => safeCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function safeCodePoint(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) return '\uFFFD';
  return String.fromCodePoint(value);
}

function safeTag(tag) {
  const value = String(tag || '');
  if (!/^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(value)) throw badRequest(`Invalid XML tag '${value}'.`);
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function textBetween(xml, tag) {
  const safe = safeTag(tag);
  const re = new RegExp(`<${safe}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safe}>`, 'i');
  const match = re.exec(String(xml ?? ''));
  return match ? decodeXml(match[1].trim()) : '';
}

export function blocks(xml, tag) {
  const safe = safeTag(tag);
  const re = new RegExp(`<${safe}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safe}>`, 'gi');
  const output = [];
  let match;
  const value = String(xml ?? '');
  while ((match = re.exec(value))) output.push(match[1]);
  return output;
}

export function parseObjectListXml(xml, options = {}) {
  assertSafeXml(xml, options);
  const items = [];
  const maxItems = Math.max(1, Number(options.maxItems) || 10_000);
  const push = (item) => {
    if (items.length >= maxItems) throw tooLarge('XML object list exceeded maxItems.', { maxItems });
    items.push(item);
  };

  for (const block of blocks(xml, 'Contents')) {
    const key = textBetween(block, 'Key') || textBetween(block, 'Name');
    if (!key) continue;
    push({
      key,
      name: key.split('/').filter(Boolean).pop() || key,
      type: 'file',
      size: Number(textBetween(block, 'Size') || 0),
      etag: textBetween(block, 'ETag').replace(/^"|"$/g, '') || null,
      lastModified: textBetween(block, 'LastModified') || null,
      storageClass: textBetween(block, 'StorageClass') || null,
    });
  }

  for (const block of blocks(xml, 'Blob')) {
    const key = textBetween(block, 'Name');
    if (!key) continue;
    push({
      key,
      name: key.split('/').filter(Boolean).pop() || key,
      type: 'file',
      size: Number(textBetween(block, 'Content-Length') || 0),
      etag: textBetween(block, 'Etag') || textBetween(block, 'ETag') || null,
      lastModified: textBetween(block, 'Last-Modified') || null,
    });
  }

  for (const block of blocks(xml, 'CommonPrefixes')) {
    const prefix = textBetween(block, 'Prefix');
    if (prefix) push({ key: prefix, name: prefix.split('/').filter(Boolean).pop() || prefix, type: 'dir' });
  }

  for (const block of blocks(xml, 'BlobPrefix')) {
    const prefix = textBetween(block, 'Name');
    if (prefix) push({ key: prefix, name: prefix.split('/').filter(Boolean).pop() || prefix, type: 'dir' });
  }

  const nextCursor = textBetween(xml, 'NextContinuationToken') || textBetween(xml, 'NextMarker') || '';
  const truncated = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(String(xml ?? '')) || Boolean(nextCursor);
  return { items, nextCursor: nextCursor || null, truncated };
}
