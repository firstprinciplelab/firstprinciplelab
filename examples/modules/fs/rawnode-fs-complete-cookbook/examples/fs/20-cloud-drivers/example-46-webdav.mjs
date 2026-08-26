import assert from 'node:assert/strict';
import http from 'node:http';
import { createRNFS } from '#fs';
import { closeServer, listen } from '#cookbook/http.mjs';
import { runMain } from '#cookbook/main.mjs';

function davXml(pathname, content = '') {
  const size = Buffer.byteLength(content);
  return `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>${pathname}</d:href><d:propstat><d:prop><d:getcontentlength>${size}</d:getcontentlength><d:getcontenttype>text/plain</d:getcontenttype><d:getetag>"etag-${size}"</d:getetag><d:resourcetype/></d:prop></d:propstat></d:response></d:multistatus>`;
}

export async function run() {
  const objects = new Map();
  const expectedAuth = `Basic ${Buffer.from('rnfs:secret').toString('base64')}`;
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== expectedAuth) { res.writeHead(401); res.end(); return; }
    const key = decodeURIComponent(req.url.replace(/^\/dav\/?/, ''));
    if (req.method === 'PUT') { const chunks=[]; for await (const chunk of req) chunks.push(chunk); objects.set(key, Buffer.concat(chunks)); res.writeHead(201, { etag:'"written"' }); res.end(); return; }
    if (req.method === 'GET') { const body=objects.get(key); if (!body) { res.writeHead(404); res.end(); return; } const range=req.headers.range; if (range) { const match=/bytes=(\d+)-(\d+)/.exec(range); const start=Number(match[1]); const end=Number(match[2]); res.writeHead(206, { 'content-length':end-start+1 }); res.end(body.subarray(start,end+1)); return; } res.writeHead(200, { 'content-length':body.length }); res.end(body); return; }
    if (req.method === 'PROPFIND') { const body=objects.get(key) || Buffer.alloc(0); res.writeHead(207, { 'content-type':'application/xml' }); res.end(davXml(`/dav/${key}`, body)); return; }
    if (req.method === 'DELETE') { objects.delete(key); res.writeHead(204); res.end(); return; }
    if (req.method === 'MKCOL') { res.writeHead(201); res.end(); return; }
    res.writeHead(405); res.end();
  });
  const address = await listen(server);
  const fs = createRNFS({
    audit:{ enabled:false },
    mounts:{ dav:{ driver:'webdav', scheme:'webdav', baseUrl:`${address.origin}/dav/`, username:'rnfs', password:'secret', network:{ mode:'compat', allowHttp:true, allowPrivateNetworks:true } } },
  });
  try {
    await fs.write('webdav://dav/docs/a.txt', 'webdav', { contentLength:6, contentType:'text/plain' });
    assert.equal(await fs.getText('webdav://dav/docs/a.txt', { maxBytes:32 }), 'webdav');
    const ranged = await fs.getText('webdav://dav/docs/a.txt', { maxBytes:8, range:'bytes=1-3' });
    assert.equal(ranged, 'ebd');
    const stat = await fs.stat('webdav://dav/docs/a.txt');
    const listed = await fs.list('webdav://dav/docs', { limit:10 });
    const controller = new AbortController(); controller.abort(new Error('WebDAV cancelled.'));
    await assert.rejects(fs.read('webdav://dav/docs/a.txt', { signal:controller.signal }), /cancel|abort/i);
    await fs.remove('webdav://dav/docs/a.txt');
    return { ok:true, authenticated:true, stat, listed:listed.items.length, cancellation:true, timeoutContract:'operation timeout propagates to HttpClient', limitations:'list cursor and atomicity are server-defined' };
  } finally { await fs.close(); await closeServer(server); }
}
await runMain(import.meta.url, run);
