'use strict';

// src/tcp/core/SecureServer.js
import tls from 'node:tls';
import { BaseRawNodeServer } from './BaseServer.js';

export default class SecureRawNodeServer extends BaseRawNodeServer {
  constructor(skin, tlsOptions = {}, options = {}) {
    // keep compatibility: old signature was (skin, options)
    // If caller passes only 2 args and it looks like options, treat it as options.
    if (tlsOptions && !tlsOptions.key && !tlsOptions.cert && !tlsOptions.pfx && !tlsOptions.ca) {
      super(skin, tlsOptions);
      this.tlsOptions = {};
    } else {
      super(skin, options);
      this.tlsOptions = tlsOptions || {};
    }
  }

  _createServer() {
    return tls.createServer(
      {
        ...this.tlsOptions,
        allowHalfOpen: this.options.allowHalfOpen,
        pauseOnConnect: this.options.pauseOnConnect
      },
      (socket) => this._handleConnection(socket)
    );
  }
}
