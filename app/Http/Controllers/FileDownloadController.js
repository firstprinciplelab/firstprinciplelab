'use strict';

import Controller from '#routes-http/controller/Controller.js';
import { getFileRuntime } from '#app/Files/Runtime/FileRuntime.js';
import { param, query } from '#app/Files/Http/fileRequest.js';

export default class FileDownloadController extends Controller {
  async download(req, res) {
    const runtime = await getFileRuntime();
    const result = await runtime.downloads.consume(
      param(req, 'intent'), query(req, 'token'), req.fileActor,
    );
    const inline = result.intent.disposition === 'inline' && result.preview.allowed;
    res.status?.(200);
    res.set?.({
      'Content-Type': inline ? result.preview.mimeType : 'application/octet-stream',
      'Content-Length': String(result.version.bytes),
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'private, no-store, max-age=0',
      'Content-Security-Policy': result.preview.contentSecurityPolicy,
    });
    if (inline) res.set?.('Content-Disposition', `inline; filename="${safeName(result.version.safeName)}"`);
    else res.attachment?.(result.version.safeName);
    await res.sendStream(result.stream, { signal: req.signal });
    return res;
  }
}

function safeName(value) { return String(value || 'download').replace(/[\r\n"\\]/g, '-').slice(0, 255); }
