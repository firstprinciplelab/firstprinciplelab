import assert from 'node:assert/strict';
import http from 'node:http';
import { createRNFS } from '#fs';
import { closeServer, listen } from '#cookbook/http.mjs';
import { runMain } from '#cookbook/main.mjs';

export async function run() {
  const body = Buffer.from('cdn-object');
  const server = http.createServer((req,res) => {
    if (req.url === '/redirect') { res.writeHead(302, { location:'http://127.0.0.1/private' }); res.end(); return; }
    if (req.method === 'HEAD') { res.writeHead(200, { 'content-length':body.length, 'content-type':'text/plain', etag:'"not-a-content-hash"', 'cache-control':'public,max-age=60' }); res.end(); return; }
    if (req.method === 'GET') { const match=/bytes=(\d+)-(\d+)/.exec(req.headers.range || ''); if (match) { const start=Number(match[1]), end=Number(match[2]); res.writeHead(206, { 'content-length':end-start+1, 'cache-control':'public,max-age=60' }); res.end(body.subarray(start,end+1)); return; } res.writeHead(200, { 'content-length':body.length, 'cache-control':'public,max-age=60' }); res.end(body); return; }
    res.writeHead(405); res.end();
  });
  const address=await listen(server);
  const fs=createRNFS({ compatibility:{ profile:'strict' }, audit:{ enabled:false }, mounts:{ cdn:{ driver:'cdn', scheme:'http', baseUrl:`${address.origin}/`, headers:{ 'x-api-key':'secret-value' }, network:{ mode:'compat', allowHttp:true, allowPrivateNetworks:true, allowedHosts:['127.0.0.1'] } } } });
  try {
    const stat=await fs.stat('http://cdn/object.txt');
    assert.equal(stat.cacheControl,'public,max-age=60');
    assert.equal(await fs.getText('http://cdn/object.txt',{ maxBytes:32, range:'bytes=0-2' }),'cdn');
    const signed=await fs.presign('http://cdn/object.txt');
    assert.equal(signed.redactedHeaders['x-api-key'],'[redacted]');
    await assert.rejects(fs.write('http://cdn/object.txt','x'), (error)=>error.code==='RNFS_READONLY');
    const productionDenied=createRNFS({ audit:{enabled:false}, mounts:{ remote:{ driver:'http', baseUrl:`${address.origin}/`, network:{ mode:'production', allowHttp:false, allowPrivateNetworks:false } } } });
    try { await assert.rejects(productionDenied.read('http://remote/object.txt'), /protocol|private|denied/i); } finally { await productionDenied.close(); }
    return { ok:true, allowedHost:true, range:true, cacheControl:stat.cacheControl, redirects:'disabled by default; private redirect targets are re-authorized', readOnlyError:'RNFS_READONLY', ssrfPolicy:true, etagWarning:'ETag is not treated as a content hash' };
  } finally { await fs.close(); await closeServer(server); }
}
await runMain(import.meta.url, run);
