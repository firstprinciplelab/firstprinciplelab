'use strict';

function normalizeEtag(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  return text.startsWith('W/') || text.startsWith('"') ? text : `"${text}"`;
}

function splitEtags(value) {
  return String(value || '').split(',').map((item) => item.trim()).filter(Boolean);
}

export class ConditionalRequestEvaluator {
  evaluate(request = {}, metadata = {}) {
    const method = String(request.method || 'GET').toUpperCase();
    const headers = request.headers || {};
    const etag = normalizeEtag(metadata.etag || metadata.hashes?.sha256 || metadata.sha256);
    const modifiedAt = metadata.updatedAt || metadata.lastModified || metadata.mtime || null;
    const lastModified = modifiedAt ? new Date(modifiedAt) : null;
    const ifMatch = headers['if-match'] || headers['If-Match'];
    const ifNoneMatch = headers['if-none-match'] || headers['If-None-Match'];
    const ifModifiedSince = headers['if-modified-since'] || headers['If-Modified-Since'];
    const ifUnmodifiedSince = headers['if-unmodified-since'] || headers['If-Unmodified-Since'];

    if (ifMatch && etag) {
      const matches = splitEtags(ifMatch);
      if (!matches.includes('*') && !matches.includes(etag)) return { allowed: false, status: 412, reason: 'if-match' };
    }
    if (ifUnmodifiedSince && lastModified && Number.isFinite(lastModified.getTime())) {
      const since = new Date(ifUnmodifiedSince);
      if (Number.isFinite(since.getTime()) && lastModified.getTime() > since.getTime()) return { allowed: false, status: 412, reason: 'if-unmodified-since' };
    }
    if (ifNoneMatch && etag) {
      const matches = splitEtags(ifNoneMatch);
      if (matches.includes('*') || matches.includes(etag)) {
        return { allowed: false, status: method === 'GET' || method === 'HEAD' ? 304 : 412, reason: 'if-none-match' };
      }
    }
    if (!ifNoneMatch && ifModifiedSince && lastModified && Number.isFinite(lastModified.getTime())) {
      const since = new Date(ifModifiedSince);
      if (Number.isFinite(since.getTime()) && Math.floor(lastModified.getTime() / 1000) <= Math.floor(since.getTime() / 1000)) {
        return { allowed: false, status: 304, reason: 'if-modified-since' };
      }
    }
    return { allowed: true, status: 200, etag, lastModified: lastModified?.toUTCString?.() || null };
  }
}

export default ConditionalRequestEvaluator;
