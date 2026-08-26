// src/submodules/tcp/skins/socket/Protocol.js
import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import RoomManager from './RoomManager.js';
import { frameMessage, unframe } from '../../utils/Framer.js';



export default class SocketSkin extends EventEmitter {
    constructor() {
        super();
        this.buffers = new WeakMap();
        this.rooms = new RoomManager();
        this.callbacks = new WeakMap(); // Map<Socket, Map<ID, Function>>
		global.io = this;
    }


	// ... New method ...
    _handlePacket(socket, payload, type) {
        if (type === 2) {
            // BINARY MODE: Emit as 'stream-chunk'
            // We assume the user has set up a listener for raw data
            this.emit('stream-chunk', socket, payload);
            return;
        }

        // JSON MODE (Standard)
        try {
            const packet = JSON.parse(payload.toString());
            // ... existing JSON logic (acks, events) ...
             if (packet.event) {
                this.emit(packet.event, socket, packet.data);
            }
        } catch (e) {
            console.error('JSON Error', e);
        }
    }


	/**
     * LOCAL ONLY broadcast (used by Cluster Relay)
     */
    localTo(roomName, event, data) {
        const sockets = this.rooms.getSockets(roomName);
        if (!sockets.length) return;
        const [header, body] = frameMessage({ event, data });
        const packet = Buffer.concat([header, body]);
        for (const s of sockets) s.write(packet);
    }

    /**
     * CLUSTER AWARE broadcast
     */
    to(roomName) {
        return {
            emit: (event, data) => {
                // 1. Send to Local Sockets
                this.localTo(roomName, event, data);

                // 2. Send to Cluster (IPC)
                if (process.send) {
                    process.send({
                        cmd: 'BROADCAST',
                        room: roomName,
                        event,
                        data
                    });
                }
            }
        };
    }

    // --- PUBLIC API ---

    /**
     * Send with Acknowledgement
     * io.send(socket, 'update', data, (response) => { ... })
     */
    send(socket, event, data, callback) {
        const packet = { event, data };

        // If callback provided, attach an ID
        if (callback) {
            // Initialize callback map for this socket if missing
            if (!this.callbacks.has(socket)) {
                this.callbacks.set(socket, new Map());
            }

            // Generate simple ID (Timestamp + Random suffix for speed)
            const id = Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
            packet.id = id;

            // Store the callback
            this.callbacks.get(socket).set(id, callback);
        }

        const [header, body] = frameMessage(packet);
        socket.write(Buffer.concat([header, body]));
    }

    to(roomName) {
        return {
            emit: (event, data) => {
                const sockets = this.rooms.getSockets(roomName);
                if (!sockets.length) return;

                // Broadcasts usually don't support acks in standard Socket.io
                // because you'd get N callbacks. We skip 'id' generation here.
                const [header, body] = frameMessage({ event, data });
                const packet = Buffer.concat([header, body]);

                for (const socket of sockets) {
                    if (!socket.destroyed) socket.write(packet);
                }
            }
        };
    }

    // --- INTERNALS ---

    onConnection(socket) {
        this.buffers.set(socket, Buffer.alloc(0));
        socket.join = (room) => this.rooms.join(socket, room);
        socket.leave = (room) => this.rooms.leave(socket, room);
        this.emit('connection', socket);
    }

    onDisconnect(socket) {
        this.rooms.leaveAll(socket);
        this.buffers.delete(socket);
        this.callbacks.delete(socket); // Cleanup pending callbacks
        this.emit('disconnect', socket);
    }

  onData(socket, chunk) {
        let prev = this.buffers.get(socket) || Buffer.alloc(0);
        let buffer = prev.length > 0 ? Buffer.concat([prev, chunk]) : chunk;
        let offset = 0;

        while (true) {
            // 1. unframe() now returns 'type' (1=JSON, 2=Binary)
            const frame = unframe(buffer, offset);
            if (!frame) break;

            // 2. PASS THE TYPE HERE
            // We pass frame.type as the 3rd argument
            this._handleMessage(socket, frame.payload, frame.type);

            offset += frame.length;
        }

        if (offset < buffer.length) {
            this.buffers.set(socket, buffer.subarray(offset));
        } else {
            this.buffers.set(socket, Buffer.alloc(0));
        }
    }


	// 3. UPDATE THE HANDLER SIGNATURE
    _handleMessage(socket, payload, type) {
        // CASE A: Binary Data (File Stream)
        if (type === 2) {
            // Do NOT try to JSON.parse this. It is raw bytes.
            // Emit it immediately for file writing.
            this.emit('stream-chunk', socket, payload);
            return;
        }

        // CASE B: JSON Command (Standard)
        // type === 1 (or undefined if old client)
        try {
            const packet = JSON.parse(payload.toString());

            // ... existing Ack logic ...
            if (packet.ack) {
                const socketCallbacks = this.callbacks.get(socket);
                if (socketCallbacks && socketCallbacks.has(packet.ack)) {
                    const fn = socketCallbacks.get(packet.ack);
                    fn(packet.data);
                    socketCallbacks.delete(packet.ack);
                }
                return;
            }

            // ... existing Event logic ...
            if (packet.event) {
                let ackFn = null;
                if (packet.id) {
                    ackFn = (responseData) => {
                        const responsePacket = { ack: packet.id, data: responseData };
                        const [h, b] = frameMessage(responsePacket);
                        socket.write(Buffer.concat([h, b]));
                    };
                }
                this.emit(packet.event, socket, packet.data, ackFn);
            }
        } catch (e) {
            console.error("Protocol Error", e);
        }
    }

    _handleMessages(socket, payload) {
        try {
            const packet = JSON.parse(payload.toString());

            // CASE 1: Incoming Acknowledgement Response
            if (packet.ack) {
                const socketCallbacks = this.callbacks.get(socket);
                if (socketCallbacks && socketCallbacks.has(packet.ack)) {
                    const fn = socketCallbacks.get(packet.ack);
                    fn(packet.data);
                    socketCallbacks.delete(packet.ack); // Clear memory
                }
                return;
            }

            // CASE 2: Standard Event
            if (packet.event) {
                // Prepare the "ack" function used by the handler
                // socket.on('event', (data, ack) => { ack('response'); })
                let ackFn = null;
                if (packet.id) {
                    ackFn = (responseData) => {
                        const responsePacket = { ack: packet.id, data: responseData };
                        const [h, b] = frameMessage(responsePacket);
                        socket.write(Buffer.concat([h, b]));
                    };
                }

                this.emit(packet.event, socket, packet.data, ackFn);
            }
        } catch (e) {
            console.error("Protocol Error", e);
        }
    }
}



