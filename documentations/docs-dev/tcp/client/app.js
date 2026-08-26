'use strict';

import net from 'node:net';
import { EventEmitter } from 'node:events';
import { MessageParser } from './framer.js';

export class TcpClient extends EventEmitter {
    constructor(options = {}) {
        super();
        this.port = options.port || 3000;
        this.host = options.host || '127.0.0.1';
        this.autoReconnect = options.autoReconnect !== false;
        this.reconnectInterval = 1000;
        this.maxRetries = options.maxRetries || 10;
        
        this.socket = null;
        this.parser = new MessageParser(this._onPacket.bind(this));
        
        this._connected = false;
        this._retries = 0;
        this._queue = []; // Offline packet queue
        
        // RPC State
        this._rpcMap = new Map(); // Map<id, {resolve, reject, timer}>
        this._rpcId = 0;
    }


    connect() {
        if (this._connected) return;

        this.socket = new net.Socket();

        this.socket.connect(this.port, this.host, () => {
            console.log('✅ Connected to Server');
            this._connected = true;
            this._retries = 0;
            this.emit('connect');
            this._flushQueue();
        });

        // Pipe data into our smart parser
        this.socket.on('data', (chunk) => this.parser.parse(chunk));

        this.socket.on('close', () => this._handleClose());
        this.socket.on('error', (err) => {
            if (err.code !== 'ECONNREFUSED') console.error('Socket Error:', err.message);
        });

        return this;
    }

    /**
     * Send a fire-and-forget message.
     */
    emit(event, data) {
        const packet = { e: event, d: data };
        this._send(packet);
    }

    /**
     * RPC: Send a request and wait for a response.
     * @returns {Promise}
     */
    request(event, data, timeout = 5000) {
        return new Promise((resolve, reject) => {
            const id = ++this._rpcId;
            const packet = { e: event, d: data, id };

            // 1. Set Timeout Guard
            const timer = setTimeout(() => {
                this._rpcMap.delete(id);
                reject(new Error('RPC_TIMEOUT'));
            }, timeout);

            // 2. Store Promise
            this._rpcMap.set(id, { resolve, reject, timer });

            // 3. Send
            this._send(packet);
        });
    }

    _send(packet) {
        // Pack data using our Framing protocol
        const buffer = MessageParser.pack(packet);

        if (this._connected && this.socket) {
            this.socket.write(buffer);
        } else {
            // Enterprise Feature: Offline Queueing
            if (this._queue.length < 1000) { // Limit queue size
                this._queue.push(buffer);
            }
        }
    }

    _onPacket(buffer) {
        try {
            const json = JSON.parse(buffer.toString());
            
            // Is this an RPC Response?
            if (json.ack && this._rpcMap.has(json.ack)) {
                const { resolve, timer } = this._rpcMap.get(json.ack);
                clearTimeout(timer);
                this._rpcMap.delete(json.ack);
                resolve(json.d); // Resolve Promise
                return;
            }

            // Standard Event
            // Server sends: { e: 'chat', d: 'hello' }
            if (json.e) {
                super.emit(json.e, json.d);
            }
        } catch (err) {
            console.error('Packet Parse Error', err);
        }
    }

    _flushQueue() {
        while (this._queue.length > 0) {
            const buffer = this._queue.shift();
            this.socket.write(buffer);
        }
    }

    _handleClose() {
        this._connected = false;
        this.emit('disconnect');

        if (this.autoReconnect) {
            const delay = Math.min(this.reconnectInterval * (2 ** this._retries), 10000); // Exponential Backoff
            console.log(`⚠️ Connection lost. Retrying in ${delay}ms...`);
            
            setTimeout(() => {
                this._retries++;
                this.connect();
            }, delay);
        }
    }
}