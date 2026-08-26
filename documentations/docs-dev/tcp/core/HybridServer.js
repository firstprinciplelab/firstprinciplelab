'use strict';

// src/submodules/tcp/core/HybridServer.js
import net from 'node:net';
import http from 'node:http';

const METHOD_PREFIXES = [
  'GET ', 'POST ', 'PUT ', 'DELETE ', 'PATCH ', 'HEAD ', 'OPTIONS ', 'CONNECT ', 'TRACE ',
  'PRI ' // HTTP/2 preface begins with "PRI "
].map((s) => Buffer.from(s, 'ascii'));

function looksLikeHttp(buf) {
  if (!buf || buf.length < 4) return false;
  for (const p of METHOD_PREFIXES) {
    if (buf.length >= p.length && buf.subarray(0, p.length).equals(p)) return true;
  }
  return false;
}

export default class HybridServer {
  constructor(tcpSkin, httpApp, udpApp = null) {
    this.tcpSkin = tcpSkin;
    this.httpApp = httpApp;
    this.udpApp = udpApp;

    this.httpServer = http.createServer(this.httpApp);

    this.server = net.createServer({ pauseOnConnect: true }, (socket) => {
      socket.once('data', (firstChunk) => {
        if (looksLikeHttp(firstChunk)) {
          // Hand off to HTTP server
          socket.pause();
          socket.unshift(firstChunk);
          this.httpServer.emit('connection', socket);
          socket.resume();
          return;
        }

        // Hand off to TCP skin
        try { this.tcpSkin.onConnection(socket); } catch {}
        try { this.tcpSkin.onData(socket, firstChunk); } catch {}

        socket.on('data', (chunk) => this.tcpSkin.onData(socket, chunk));
        socket.on('end', () => this.tcpSkin.onDisconnect?.(socket));
        socket.resume();
      });
    });
  }

  listen(port, cb) {
    let started = 0;
    const total = this.udpApp ? 2 : 1;

    const check = () => {
      if (++started === total && cb) cb();
    };

    this.server.listen(port, () => {
      if (this.udpApp) {
        this.udpApp.listen(port).then(check);
      } else {
        check();
      }
    });
  }
}
