'use strict';

// src/submodules/tcp/core/Server.js
import net from 'node:net';
import { BaseRawNodeServer } from './BaseServer.js';

export default class RawNodeServer extends BaseRawNodeServer {
  _createServer() {
    return net.createServer(
      {
        allowHalfOpen: this.options.allowHalfOpen,
        pauseOnConnect: this.options.pauseOnConnect
      },
      (socket) => this._handleConnection(socket)
    );
  }
}
