'use strict';

import { extensionOf, sanitizeContentType } from '../support/index.js';

const EXTENSIONS = Object.freeze({
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.json': 'application/json', '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv', '.html': 'text/html', '.htm': 'text/html',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
  '.zip': 'application/zip', '.gz': 'application/gzip', '.tar': 'application/x-tar', '.7z': 'application/x-7z-compressed',
});

export class ContentTypeDetector {
  detect(buffer, options = {}) {
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    const signature = detectSignature(bytes);
    const extensionType = EXTENSIONS[extensionOf(options.filename || options.uri || '')] || null;
    const declared = options.declaredContentType ? sanitizeContentType(options.declaredContentType) : null;
    const contentType = signature.contentType || extensionType || declared || 'application/octet-stream';
    return Object.freeze({
      contentType,
      confidence: signature.contentType ? 'signature' : (extensionType ? 'extension' : (declared ? 'declared' : 'unknown')),
      signature: signature.signature || null,
      extensionContentType: extensionType,
      declaredContentType: declared,
      mismatch: !!(declared && signature.contentType && declared !== signature.contentType),
      activeContent: signature.activeContent === true,
      polyglot: signature.polyglot === true,
      text: signature.text === true,
      container: signature.container || null,
    });
  }

  fromFilename(filename, fallback = 'application/octet-stream') { return EXTENSIONS[extensionOf(filename)] || fallback; }
}

function detectSignature(bytes) {
  if (starts(bytes, [0xff, 0xd8, 0xff])) return { contentType: 'image/jpeg', signature: 'jpeg' };
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { contentType: 'image/png', signature: 'png' };
  if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') return { contentType: 'image/gif', signature: 'gif' };
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return { contentType: 'image/webp', signature: 'webp' };
  if (ascii(bytes, 0, 4) === '%PDF') return { contentType: 'application/pdf', signature: 'pdf' };
  if (starts(bytes, [0x50, 0x4b, 0x03, 0x04]) || starts(bytes, [0x50, 0x4b, 0x05, 0x06]) || starts(bytes, [0x50, 0x4b, 0x07, 0x08])) return { contentType: 'application/zip', signature: 'zip' };
  if (starts(bytes, [0x1f, 0x8b])) return { contentType: 'application/gzip', signature: 'gzip' };
  if (ascii(bytes, 0, 4) === 'OggS') return { contentType: 'application/ogg', signature: 'ogg', container: 'ogg' };
  if (ascii(bytes, 0, 4) === 'fLaC') return { contentType: 'audio/flac', signature: 'flac' };
  if (ascii(bytes, 0, 3) === 'ID3' || (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return { contentType: 'audio/mpeg', signature: 'mp3' };
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WAVE') return { contentType: 'audio/wav', signature: 'wav' };
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4);
    const quicktime = brand === 'qt  ';
    return { contentType: quicktime ? 'video/quicktime' : 'video/mp4', signature: 'iso-bmff', container: brand.trim() || 'mp4' };
  }
  if (starts(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return { contentType: 'video/webm', signature: 'ebml', container: 'webm-or-matroska' };
  const text = bytes.subarray(0, Math.min(bytes.length, 64 * 1024)).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (/^<\?xml\b|^<svg\b/i.test(text)) {
    const activeContent = /<script\b|\bon\w+\s*=|javascript:|<foreignObject\b|data:text\/html/i.test(text);
    return { contentType: 'image/svg+xml', signature: 'svg', activeContent, text: true };
  }
  if (/^<!doctype\s+html\b|^<html\b/i.test(text)) return { contentType: 'text/html', signature: 'html', activeContent: true, text: true };
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try { JSON.parse(text); return { contentType: 'application/json', signature: 'json', text: true }; } catch {}
  }
  if (looksText(bytes)) return { contentType: 'text/plain', signature: 'text', text: true };
  return { contentType: null, signature: null };
}

function starts(buffer, bytes) { return bytes.every((value, index) => buffer[index] === value); }
function ascii(buffer, offset, length) { return buffer.length >= offset + length ? buffer.subarray(offset, offset + length).toString('ascii') : ''; }
function looksText(bytes) {
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  if (!sample.length) return true;
  let controls = 0;
  for (const byte of sample) if (byte === 0 || (byte < 0x09) || (byte > 0x0d && byte < 0x20)) controls += 1;
  return controls / sample.length < 0.01;
}

export default ContentTypeDetector;
