'use strict';

import tls from 'node:tls';
import TcpClient from './index.js';

export class SecureTcpClient extends TcpClient {
  constructor(host, port, options = {}) {
    super(host, port, options, { deferSocketInitialization: true });
    this.tlsOptions = { ...(options.tls || options.tlsOptions || {}) };
  }

  _createSocket() {
    if (this.options.socketFactory) return super._createSocket();
    // tls.connect() owns creation and starts the handshake. Event listeners are
    // attached synchronously by TcpClient immediately after this method returns.
    return tls.connect({
      ...this.tlsOptions,
      host: this.host,
      port: this.port,
    });
  }

  _readyEvent() { return 'secureConnect'; }
  _beginConnect() {}
}

export default SecureTcpClient;
