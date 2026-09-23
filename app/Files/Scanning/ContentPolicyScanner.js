'use strict';

import FileScanner from './FileScanner.js';

const SCRIPT_MARKERS = [
  '<script', 'javascript:', '<?php', '<iframe', 'document.cookie', 'eval(',
];

export class ContentPolicyScanner extends FileScanner {
  constructor(options = {}) {
    super({ id: 'content-policy', required: true });
    this.maxTextBytes = Math.max(1024, Number(options.maxTextBytes || 1024 * 1024));
  }

  async scan(context = {}) {
    const stream = await context.openStream();
    const chunks = [];
    let bytes = 0;
    for await (const chunk of stream) {
      const value = Buffer.from(chunk);
      const remaining = this.maxTextBytes - bytes;
      if (remaining > 0) chunks.push(value.subarray(0, remaining));
      bytes += value.length;
      if (bytes >= this.maxTextBytes) break;
    }
    const sample = Buffer.concat(chunks).toString('utf8').toLowerCase();
    const findings = SCRIPT_MARKERS.filter((marker) => sample.includes(marker));
    const riskyTextType = ['text/html', 'image/svg+xml', 'text/javascript', 'application/javascript']
      .includes(String(context.version.detectedMimeType || context.version.declaredMimeType).toLowerCase());
    const passed = !riskyTextType && findings.length === 0;
    return Object.freeze({
      scanner: this.id,
      status: passed ? 'PASS' : 'FAIL',
      findings: Object.freeze(findings.map((marker) => ({ code: 'ACTIVE_CONTENT_MARKER', marker }))),
      scannedBytes: Math.min(bytes, this.maxTextBytes),
    });
  }
}

export default ContentPolicyScanner;
