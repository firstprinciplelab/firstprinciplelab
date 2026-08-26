'use strict';

// src/udp/client/client.js
import { createSocket } from 'node:dgram';
import { EventEmitter } from 'node:events';
import { PACKET_TYPES, MAX_CHUNK_SIZE } from '../protocol/opcodes.js';
import { writeHeader, readHeader } from '../protocol/header.js';
import { ReassemblyBucket } from '../utils/reassembly.js';
import { globalPool } from '../utils/buffer-pool.js';

const RESEND_INTERVAL = 200;
const MAX_RETRIES = 5;

export class Client extends EventEmitter {
    constructor() {
        super();
        this.socket = createSocket('udp4');
        
        // Connection Info
        this.port = null;
        this.address = null;
        this.isConnected = false;

        // Reliability State (Mirrors Peer.js)
        this.localSeq = 1;      // Next ID to send
        this.remoteSeq = 0;     // Last ID received
        this.pending = new Map(); // Packets waiting for ACK
        this.reassembly = new ReassemblyBucket();

        // Heartbeat / Retry Loop
        this.interval = null;

        this._attachListeners();
    }

    /**
     * "Connect" to the server (UDP is connectionless, but we set the destination)
     */
    connect(port, address = '127.0.0.1') {
        this.port = port;
        this.address = address;
        this.isConnected = true;

        // Start the reliability loop
        this.interval = setInterval(() => this._tick(), 100);

        // Optional: Send a Handshake packet to wake up the server session
        this._sendControl(PACKET_TYPES.HANDSHAKE);
        
        console.log(`[UDP Client] Target set to ${address}:${port}`);
    }

    /**
     * Send a JSON message to a route path
     * @param {string} path - The route name (e.g., 'login')
     * @param {Object} data - The payload
     * @param {boolean} reliable - Whether to guarantee delivery
     */
    send(path, data, reliable = true) {
        if (!this.isConnected) throw new Error('Client not connected');

        const payload = JSON.stringify({ p: path, d: data });
        const buffer = Buffer.from(payload);

        // Traffic Cop: Fragment vs Standard
        if (buffer.length <= MAX_CHUNK_SIZE) {
            const type = reliable ? PACKET_TYPES.RELIABLE : PACKET_TYPES.UNRELIABLE;
            this._sendStandard(buffer, type);
        } else {
            // Fragments are always reliable
            this._sendFragmented(buffer);
        }
    }

    close() {
        clearInterval(this.interval);
        this.socket.close();
        this.isConnected = false;
        this.emit('disconnect');
    }

    // --- INTERNAL RELIABILITY LOGIC (Mirrors Server Peer) ---

    _attachListeners() {
        this.socket.on('message', (msg) => {
            const packet = readHeader(msg);
            if (!packet) return;

            const { type, seq, ack, payload } = packet;

            // 1. Handle ACKs
            if (type === PACKET_TYPES.ACK) {
                if (this.pending.has(ack)) {
                    this.pending.delete(ack); // Success!
                }
                return;
            }

            // 2. Handle Incoming Data
            this._handleIncoming(type, seq, payload);
        });
    }

    _handleIncoming(type, seq, payload) {
        // A. Fragments
        if (type === PACKET_TYPES.FRAGMENT) {
            this._sendAck(seq); // Always ACK
            
            // Reassembly logic
            const fragId = payload.readUInt16BE(0);
            const index = payload.readUInt16BE(2);
            const total = payload.readUInt16BE(4);
            const data = payload.subarray(6);

            const fullMsg = this.reassembly.add(fragId, index, total, data);
            if (fullMsg) this._processMessage(fullMsg);
            return;
        }

        // B. Standard Reliable
        if (type === PACKET_TYPES.RELIABLE) {
            this._sendAck(seq);
            if (seq <= this.remoteSeq) return; // Drop duplicate
            this.remoteSeq = seq;
            this._processMessage(payload);
        }

        // C. Standard Unreliable
        if (type === PACKET_TYPES.UNRELIABLE) {
            if (seq <= this.remoteSeq) return;
            this.remoteSeq = seq;
            this._processMessage(payload);
        }
    }

    _processMessage(buffer) {
        try {
            const json = JSON.parse(buffer.toString());
            // Protocol: { p: 'event', d: data }
            if (json.p) {
                this.emit(json.p, json.d);
            }
        } catch (e) {
            // console.error('Malformed JSON from server');
        }
    }

    _sendStandard(payload, type) {
        const seq = (type === PACKET_TYPES.UNRELIABLE) ? 0 : this.localSeq++;
        
        const packetSize = 5 + payload.length;
        const buffer = globalPool.alloc(packetSize);
        
        writeHeader(buffer, type, seq, 0);
        payload.copy(buffer, 5);

        if (type === PACKET_TYPES.RELIABLE) {
            this._trackForRetry(seq, buffer);
        }

        this._sendRaw(buffer);
    }

    _sendFragmented(payload) {
        // Similar to Peer.js _sendFragmented
        const total = Math.ceil(payload.length / MAX_CHUNK_SIZE);
        const fragId = Math.floor(Math.random() * 65535);

        for (let i = 0; i < total; i++) {
            const start = i * MAX_CHUNK_SIZE;
            const end = Math.min(start + MAX_CHUNK_SIZE, payload.length);
            const chunk = payload.subarray(start, end);

            const packetSize = 5 + 6 + chunk.length;
            const buffer = globalPool.alloc(packetSize);

            const seq = this.localSeq++;
            writeHeader(buffer, PACKET_TYPES.FRAGMENT, seq, 0);
            
            // Fragment Header
            buffer.writeUInt16BE(fragId, 5);
            buffer.writeUInt16BE(i, 7);
            buffer.writeUInt16BE(total, 9);
            chunk.copy(buffer, 11);

            this._trackForRetry(seq, buffer);
            this._sendRaw(buffer);
        }
    }

    _sendControl(type) {
        const buffer = Buffer.allocUnsafe(5);
        writeHeader(buffer, type, 0, 0);
        this._sendRaw(buffer);
    }

    _sendAck(seqToAck) {
        const buffer = Buffer.allocUnsafe(5);
        writeHeader(buffer, PACKET_TYPES.ACK, 0, seqToAck);
        this._sendRaw(buffer);
    }

    _sendRaw(buffer) {
        this.socket.send(buffer, this.port, this.address);
    }

    _trackForRetry(seq, buffer) {
        this.pending.set(seq, {
            buffer,
            retries: 0,
            lastSent: Date.now()
        });
    }

    _tick() {
        const now = Date.now();
        for (const [seq, req] of this.pending) {
            if (now - req.lastSent > RESEND_INTERVAL) {
                if (req.retries >= MAX_RETRIES) {
                    this.pending.delete(seq);
                    this.emit('timeout', seq);
                } else {
                    req.retries++;
                    req.lastSent = now;
                    this._sendRaw(req.buffer);
                }
            }
        }
        this.reassembly.cleanup();
    }
}