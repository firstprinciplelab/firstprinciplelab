'use strict';
const http = require('node:http');
const { once } = require('node:events');

/**
 * Spins an ephemeral HTTP server from a Node handler.
 * @param {(req: import('http').IncomingMessage, res: import('http').ServerResponse)=>void} handler
 */
async function withHttpServer(handler, fn) {
  const server = http.createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  const baseURL = `http://127.0.0.1:${addr.port}`;
  try { await fn({ baseURL, server }); }
  finally { await new Promise((r)=>server.close(()=>r())); }
}

module.exports = { withHttpServer };
