import net from 'node:net';
import { EventEmitter } from 'node:events';

export default class RawNodeServer extends EventEmitter {
    constructor(skin) {
        super();
        this.skin = skin;
        this.server = net.createServer(this._onConnection.bind(this));

        // Error propagation
        this.server.on('error', (err) => this.emit('error', err));
    }

    _onConnection(socket) {
        socket.setNoDelay(true);
        this.skin.onConnection(socket, this);

        socket.on('data', (chunk) => {
            this.skin.onData(socket, chunk);
        });

        socket.on('end', () => {
            this.skin.onDisconnect(socket);
        });

        socket.on('error', (err) => {
            // Ignore common disconnect noises
            if (['ECONNRESET', 'EPIPE'].includes(err.code)) return;
            console.error('Socket Error:', err.message);
        });
    }

    listen(port, host, cb) {
        // --- CRITICAL FIX ---
        // Handle: server.listen(3000, callback)
        if (typeof host === 'function') {
            cb = host;
            host = '0.0.0.0';
        }
        // --------------------

        this.server.listen(port, host, cb);
    }
}
