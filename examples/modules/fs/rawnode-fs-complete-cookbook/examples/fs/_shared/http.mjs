import { once } from 'node:events';
import http from 'node:http';

export async function listen(server, host = '127.0.0.1') {
  server.listen(0, host);
  await once(server, 'listening');
  const address = server.address();
  return { host, port: address.port, origin: `http://${host}:${address.port}` };
}

export async function closeServer(server) {
  if (!server?.listening) return;
  server.close();
  await once(server, 'close');
}

export async function request(options = {}) {
  const url = new URL(options.url);
  return new Promise((resolve, reject) => {
    const req = http.request({
      method: options.method || 'GET', hostname: url.hostname, port: url.port, path: `${url.pathname}${url.search}`,
      headers: options.headers || {}, signal: options.signal,
    }, async (res) => {
      const chunks = []; let bytes = 0; const maxBytes = options.maxBytes || 4 * 1024 * 1024;
      try {
        for await (const chunk of res) { bytes += chunk.length; if (bytes > maxBytes) throw new Error('Response exceeds maxBytes.'); chunks.push(Buffer.from(chunk)); }
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      } catch (error) { reject(error); }
    });
    req.once('error', reject);
    if (options.body && typeof options.body.pipe === 'function') options.body.pipe(req);
    else { if (options.body != null) req.write(options.body); req.end(); }
  });
}
