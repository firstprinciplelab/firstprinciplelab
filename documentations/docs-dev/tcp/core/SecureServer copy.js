import tls from 'node:tls';
import { EventEmitter } from 'node:events';

export default class SecureRawNodeServer extends EventEmitter {
    /**
     * @param {Object} skin - The Protocol Skin (Express/Socket)
     * @param {Object} options - TLS Options { key, cert, passphrase, etc. }
     */
    constructor(skin, options = {}) {
        super();
        this.skin = skin;

        // Initialize TLS Server instead of Net Server
        this.server = tls.createServer(options, this._onConnection.bind(this));

        this.server.on('error', (err) => this.emit('error', err));

        // TLS specific events
        this.server.on('tlsClientError', (err, socket) => {
            console.error('TLS Handshake Error:', err.message);
            socket.destroy();
        });
    }

    _onConnection(socket) {
        // Optimization: Nagle's algorithm is even more important to disable in TLS
        socket.setNoDelay(true);

        this.skin.onConnection(socket, this);

        socket.on('data', (chunk) => {
            this.skin.onData(socket, chunk);
        });

        socket.on('end', () => {
            this.skin.onDisconnect(socket);
        });

        socket.on('error', (err) => {
            if (['ECONNRESET', 'EPIPE'].includes(err.code)) return;
            console.error('Secure Socket Error:', err.message);
        });
    }

    listen(port, host, cb) {
        if (typeof host === 'function') {
            cb = host;
            host = '0.0.0.0';
        }
        this.server.listen(port, host, cb);
    }
}
