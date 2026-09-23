'use strict';

import path from 'node:path';
import { FileValidationError } from '../Errors/FileErrors.js';

const SIGNATURES = Object.freeze([
  { type: 'image/png', match: (b) => b.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) },
  { type: 'image/jpeg', match: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/gif', match: (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('ascii')) },
  { type: 'image/webp', match: (b) => b.subarray(0,4).toString('ascii') === 'RIFF' && b.subarray(8,12).toString('ascii') === 'WEBP' },
  { type: 'application/pdf', match: (b) => b.subarray(0, 5).toString('ascii') === '%PDF-' },
  { type: 'application/zip', match: (b) => b[0] === 0x50 && b[1] === 0x4b && [0x03,0x05,0x07].includes(b[2]) },
  { type: 'application/gzip', match: (b) => b[0] === 0x1f && b[1] === 0x8b },
]);

const EXECUTABLE_SIGNATURES = Object.freeze([
  { code: 'PE', match: (b) => b[0] === 0x4d && b[1] === 0x5a },
  { code: 'ELF', match: (b) => b[0] === 0x7f && b.subarray(1,4).toString('ascii') === 'ELF' },
  { code: 'JAVA_CLASS', match: (b) => b.subarray(0,4).equals(Buffer.from([0xca,0xfe,0xba,0xbe])) },
  { code: 'WASM', match: (b) => b.subarray(0,4).equals(Buffer.from([0x00,0x61,0x73,0x6d])) },
  { code: 'SCRIPT', match: (b) => b.subarray(0,2).toString('ascii') === '#!' },
]);

function normalizeMime(value) {
  return String(value || 'application/octet-stream').split(';')[0].trim().toLowerCase();
}

function looksText(buffer) {
  if (!buffer.length) return true;
  let controls = 0;
  for (const byte of buffer) {
    if (byte === 0) return false;
    if (byte < 9 || (byte > 13 && byte < 32)) controls += 1;
  }
  return controls / buffer.length < 0.02;
}

export class FileTypePolicy {
  constructor(options = {}) {
    this.allowedMimeTypes = new Set((options.allowedMimeTypes || []).map(normalizeMime));
    this.blockedExtensions = new Set((options.blockedExtensions || []).map((value) => String(value).replace(/^\./, '').toLowerCase()));
  }

  inspect({ originalName, declaredMimeType, prefix }) {
    const bytes = Buffer.isBuffer(prefix) ? prefix : Buffer.from(prefix || []);
    const extension = path.extname(String(originalName || '')).slice(1).toLowerCase();
    const declared = normalizeMime(declaredMimeType);

    if (this.blockedExtensions.has(extension)) {
      throw new FileValidationError(`File extension '.${extension}' is blocked.`, {
        code: 'FILE_EXTENSION_BLOCKED',
      });
    }
    for (const signature of EXECUTABLE_SIGNATURES) {
      if (signature.match(bytes)) {
        throw new FileValidationError(`Executable file signature '${signature.code}' is blocked.`, {
          code: 'FILE_EXECUTABLE_SIGNATURE_BLOCKED',
        });
      }
    }

    const detected = SIGNATURES.find((entry) => entry.match(bytes))?.type
      || (looksText(bytes) ? (declared.startsWith('text/') ? declared : 'text/plain') : declared);

    if (this.allowedMimeTypes.size && !this.allowedMimeTypes.has(detected)) {
      throw new FileValidationError(`File type '${detected}' is not allowed.`, {
        code: 'FILE_TYPE_NOT_ALLOWED',
      });
    }
    if (declared !== 'application/octet-stream' && detected !== declared) {
      const officeZip = detected === 'application/zip' && declared.startsWith('application/vnd.openxmlformats-officedocument.');
      if (!officeZip) {
        throw new FileValidationError(
          `Declared file type '${declared}' does not match detected type '${detected}'.`,
          { code: 'FILE_TYPE_MISMATCH' },
        );
      }
    }

    return Object.freeze({ extension, declaredMimeType: declared, detectedMimeType: officeZipMime(declared, detected) });
  }
}

function officeZipMime(declared, detected) {
  return detected === 'application/zip' && declared.startsWith('application/vnd.openxmlformats-officedocument.')
    ? declared
    : detected;
}

export default FileTypePolicy;
