import http from 'node:http';
import { pipeline } from 'node:stream/promises';

function json(res, status, value) { const body = Buffer.from(JSON.stringify(value)); res.writeHead(status, { 'content-type':'application/json','content-length':body.length }); res.end(body); }
function disposition(name) { return `attachment; filename="${String(name).replace(/["\\\r\n]/g, '_')}"`; }

export function createDownloadServer(app, options = {}) {
  const token = options.token || 'private-download-token';
  return http.createServer(async (req, res) => {
    if (req.method !== 'GET' || !req.url?.startsWith('/private/')) return json(res, 404, { ok:false, error:{ code:'NOT_FOUND' } });
    if (req.headers.authorization !== `Bearer ${token}`) return json(res, 401, { ok:false, error:{ code:'UNAUTHENTICATED' } });
    const name = decodeURIComponent(req.url.slice('/private/'.length)).replace(/^\/+/, '');
    const controller = new AbortController();
    res.once('close', () => { if (!res.writableEnded && !controller.signal.aborted) controller.abort(Object.assign(new Error('Download disconnected.'), { code:'DOWNLOAD_ABORTED' })); });
    try {
      const disk = app.disk('private');
      const stat = await disk.stat(name, { signal: controller.signal, authContext: { userId:'download-user' } });
      const metadata = await disk.getMetadata(name, { authContext: { userId:'download-user' } });
      const etag = `"sha256-${metadata?.hashes?.sha256 || `${stat.size}-${Math.trunc(stat.mtimeMs || 0)}`}"`;
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, { etag }); return res.end(); }
      const range = req.headers.range || null;
      const stream = await disk.read(name, { range, signal: controller.signal, authContext: { userId:'download-user' } });
      const selected = stream.rnfs?.range || null;
      const headers = {
        'content-type': metadata?.contentType || 'application/octet-stream',
        'content-disposition': disposition(name.split('/').pop()), etag, 'accept-ranges':'bytes',
        'content-length': String(selected ? (selected.end - selected.start + 1) : stat.size),
      };
      if (selected) headers['content-range'] = `bytes ${selected.start}-${selected.end}/${selected.size}`;
      res.writeHead(selected ? 206 : 200, headers);
      await pipeline(stream, res, { signal: controller.signal });
    } catch (error) {
      if (!res.headersSent) json(res, error.code === 'RNFS_NOT_FOUND' ? 404 : Number(error.status) || 500, { ok:false, error:{ code:error.code || 'DOWNLOAD_FAILED', message:error.message } });
      else res.destroy(error);
    }
  });
}
