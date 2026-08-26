import net from 'node:net';
import http from 'node:http';
import { EventEmitter } from 'node:events';

// ASCII Byte Codes for performance
// 'G'ET, 'P'OST, 'P'UT, 'D'ELETE, 'O'PTIONS, 'H'EAD, 'C'ONNECT, 'T'RACE, 'P'ATCH
const HTTP_VERBS = new Set([71, 80, 68, 79, 72, 67, 84]);

export default class HybridServer extends EventEmitter {
    /**
     * @param {Object} tcpSkin - The RawNode TCP Skin (Socket.io style)
     * @param {Function|null} httpRequestHandler - The Express/App handler (can be null if attaching later)
     * @param {Object} [udpApp] - (Optional) The RawNode UDP App
     */
    constructor(tcpSkin, httpRequestHandler, udpApp = null) {
        super();
        this.tcpSkin = tcpSkin;

        // 1. The Native HTTP Server
        // We accept 'null' so the App can attach its own router later to avoid double-execution
        this.httpServer = http.createServer(httpRequestHandler);

        // 2. The Gateway TCP Server
        this.server = net.createServer(this._onConnection.bind(this));

        // 3. UDP Server (Optional)
        this.udpApp = udpApp;

        // Configurable disambiguation time
        // If a client sends nothing for 300ms, we assume it is a passive RawNode client.
        this.DISAMBIGUATION_TIMEOUT = 300;

        // Error propagation
        this.server.on('error', (err) => this.emit('error', err));
        this.httpServer.on('error', (err) => this.emit('error', err));

        if (this.udpApp) {
            // Ensure the UDP server exposes the underlying socket for error listening
            // If udpApp.server is the RawNodeServer instance, it emits 'error' directly.
            this.udpApp.server.on('error', (err) => this.emit('error', err));
        }
    }

    _onConnection(socket) {
        let identified = false;

        // 1. The "Impatience Timer" (For Passive Clients)
        // If the client says nothing, we assume it's NOT HTTP and hand it to RawNode.
        const timer = setTimeout(() => {
            if (identified) return; // Race condition check
            identified = true;

            // Remove the sniffer listener so we don't trigger twice
            socket.removeListener('data', sniffer);

            // Handover to Raw (Passive Mode)
            // We pass null because the client hasn't sent any data yet.
            this._toRaw(socket, null);

        }, this.DISAMBIGUATION_TIMEOUT);

        // 2. The Sniffer (For Aggressive Clients)
        const sniffer = (chunk) => {
            if (identified) return;
            identified = true;
            clearTimeout(timer); // Stop the timer

            // Check signature (0-byte packets are rare but ignored)
            if (chunk.length > 0 && this._looksLikeHttp(chunk)) {
                this._toHttp(socket, chunk);
            } else {
                this._toRaw(socket, chunk);
            }
        };

        socket.once('data', sniffer);

        // Handle early errors before data arrives
        socket.on('error', (err) => {
            // Silence standard ECONNRESETs during handshake
            if (['ECONNRESET', 'EPIPE'].includes(err.code)) return;
            console.error('Gateway Socket Error', err.message);
        });
    }

    _toHttp(socket, firstChunk) {
        // Put data back for Node's HTTP parser
        socket.unshift(firstChunk);
        // Handover to Node's HTTP Module
        this.httpServer.emit('connection', socket);
    }

    _toRaw(socket, firstChunk) {
        // 1. Initialize the Skin (might send a Welcome Banner)
        this.tcpSkin.onConnection(socket, this);

        // 2. If we have data (Aggressive Client), feed it
        if (firstChunk) {
            this.tcpSkin.onData(socket, firstChunk);
        }

        // 3. Hook up standard data pumping
        socket.on('data', (chunk) => {
            this.tcpSkin.onData(socket, chunk);
        });

        socket.on('end', () => this.tcpSkin.onDisconnect(socket));
    }

    /**
     * O(1) Check: Does this look like an HTTP Method?
     */
    _looksLikeHttp(buffer) {
        return HTTP_VERBS.has(buffer[0]);
    }

    /**
     * Starts ALL servers (TCP, HTTP, and UDP) on the same port number.
     */
    listen(port, cb) {
        let started = 0;
        // Count how many servers we need to wait for (TCP is mandatory, UDP is optional)
        const total = this.udpApp ? 2 : 1;

        const check = () => {
            if (++started === total && cb) cb();
        };

        // 1. Start TCP (Handles HTTP + RawTCP)
        this.server.listen(port, () => {
            // 2. Start UDP (If provided)
            if (this.udpApp) {
                this.udpApp.listen(port).then(() => {
                    check();
                });
            } else {
                check();
            }
        });
    }
}
