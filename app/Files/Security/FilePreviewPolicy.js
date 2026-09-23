'use strict';

export class FilePreviewPolicy {
  constructor(options = {}) {
    this.maxBytes = Math.max(1, Number(options.maxBytes || 8 * 1024 * 1024));
    this.inlineMimeTypes = new Set((options.inlineMimeTypes || []).map((value) => String(value).toLowerCase()));
  }

  evaluate(version) {
    const mime = String(version?.detectedMimeType || version?.declaredMimeType || 'application/octet-stream').toLowerCase();
    const bytes = Number(version?.bytes || 0);
    const allowed = this.inlineMimeTypes.has(mime) && bytes <= this.maxBytes;
    return Object.freeze({
      allowed,
      mode: allowed ? 'INLINE' : 'DOWNLOAD_ONLY',
      mimeType: allowed ? mime : 'application/octet-stream',
      contentSecurityPolicy: "sandbox; default-src 'none'; img-src 'self' data:; style-src 'none'; script-src 'none'",
    });
  }
}

export default FilePreviewPolicy;
