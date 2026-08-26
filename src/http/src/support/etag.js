'use strict';
import { createHash } from 'node:crypto';

export function statEtag(stat, { weak = true } = {}) {
  const size = Number(stat?.size || 0).toString(16);
  const mtime = Math.trunc(Number(stat?.mtimeMs || 0)).toString(16);
  const tag = `"${size}-${mtime}"`;
  return weak ? `W/${tag}` : tag;
}

export function bufferEtag(value, { weak = false } = {}) {
  const buffer = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
  const digest = createHash('sha1').update(buffer).digest('base64url').slice(0, 27);
  const tag = `"${buffer.length.toString(16)}-${digest}"`;
  return weak ? `W/${tag}` : tag;
}

function normalizeTag(value) {
  return String(value || '').trim().replace(/^W\//, '');
}

export function etagMatches(header, etag, { weak = true } = {}) {
  if (!header || !etag) return false;
  const target = weak ? normalizeTag(etag) : String(etag).trim();
  for (const item of String(header).split(',')) {
    const candidate = item.trim();
    if (candidate === '*') return true;
    if ((weak ? normalizeTag(candidate) : candidate) === target) return true;
  }
  return false;
}
