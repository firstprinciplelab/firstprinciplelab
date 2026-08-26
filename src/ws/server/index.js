'use strict';

// src/ws/server/index.js

import { SocketIOSkin } from '#ws';

// DI bindings still work: ws/io/websocket => SocketIOSkin instance

const io = new SocketIOSkin(httpServer, {
  // WS handshake / upgrade policy
  allowedOrigins: ['https://example.com'],
  compress: true,

  // namespace resolution for ws://host/<basePath>/<nsp>
  basePath: '/ws',
  namespaceQueryKey: 'nsp',
  allowNamespaceFromPath: true,

  // engine hooks
  recovery: { enabled: false },

  // webrtc signaling config
  webrtc: {
    enabled: true,
    maxPeersPerRoom: 64,
    iceServers: [{ urls: ['stun:your-host:PORT'] }],
  },
});

// Old behavior still works
io.on('connection', (socket) => {
  socket.join('lobby');
  socket.to('lobby').emit('chat', { hello: 'world' });
});

// Namespaces
io.of('/chat').use(async (socket) => { /* auth */ });
io.of('/chat').on('connection', (socket) => {});
