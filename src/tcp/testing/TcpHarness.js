'use strict';

import net from 'node:net';
import RawNodeServer from '../core/Server.js';
import SocketSkin from '../skins/socket/Protocol.js';
import ExpressSkin from '../skins/express/index.js';
import TcpClient from '../client/index.js';
import RpcClient from '../client/RpcClient.js';
import { frameMessage } from '../utils/Framer.js';

export class TcpHarness {
  constructor(options = {}) { this.options = options; this.server = null; this.skin = null; this.clients = new Set(); this.rawSockets = new Set(); }

  async startSocket(options = {}) {
    this.skin = options.skin || new SocketSkin({ profile: 'enterprise', clusterBroadcast: false, ...(options.skinOptions || {}) });
    this.server = options.server || new RawNodeServer(this.skin, { profile: 'enterprise', host: '127.0.0.1', port: 0, ...(options.serverOptions || {}) });
    await this.server.listenAsync(0, '127.0.0.1');
    return this;
  }

  async startRpc(options = {}) {
    this.skin = options.skin || new ExpressSkin({ profile: 'enterprise', ...(options.skinOptions || {}) });
    this.server = options.server || new RawNodeServer(this.skin, { profile: 'enterprise', host: '127.0.0.1', port: 0, ...(options.serverOptions || {}) });
    await this.server.listenAsync(0, '127.0.0.1');
    return this;
  }

  address() { return this.server?.address?.() || null; }

  async client(options = {}) {
    const address = this.address();
    const client = new TcpClient(address.address === '::' ? '127.0.0.1' : address.address, address.port, options);
    this.clients.add(client);
    await client.connectAsync();
    return client;
  }

  async rpcClient(options = {}) {
    const address = this.address();
    const client = new RpcClient(address.address === '::' ? '127.0.0.1' : address.address, address.port, options);
    this.clients.add(client);
    await client.connectAsync();
    return client;
  }

  async rawSocket() {
    const address = this.address();
    const socket = net.createConnection({ host: address.address === '::' ? '127.0.0.1' : address.address, port: address.port });
    this.rawSockets.add(socket);
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
    return socket;
  }

  frame(payload, type) { const [header, body] = frameMessage(payload, type); return Buffer.concat([header, body]); }
  writeFragments(socket, buffer, sizes = [1]) { let offset = 0; let index = 0; while (offset < buffer.length) { const size = Math.max(1, sizes[index++ % sizes.length]); socket.write(buffer.subarray(offset, Math.min(buffer.length, offset + size))); offset += size; } }
  writeSticky(socket, ...buffers) { socket.write(Buffer.concat(buffers)); }

  async close() {
    await Promise.allSettled(Array.from(this.clients, (client) => client.close()));
    for (const socket of this.rawSockets) { try { socket.destroy(); } catch {} }
    this.clients.clear(); this.rawSockets.clear();
    await this.server?.close?.({ graceful: true });
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}
export default TcpHarness;
