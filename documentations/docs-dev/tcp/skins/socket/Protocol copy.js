import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import RoomManager from './RoomManager.js';

// ==========================================================
// 1. THE SHARED FRAMING LOGIC (The "4-Byte Rule")
// ==========================================================
class MessageParser {
    constructor(onMessage) {
        this.onMessage = onMessage;
        this.buffer = Buffer.alloc(0);
        this.needed = 0;
        this.state = 'HEADER'; 
    }

    parse(chunk) {
        // 1. Add new data to the pile
        this.buffer = Buffer.concat([this.buffer, chunk]);

        // 2. Loop until we run out of data
        while (true) {
            // STEP A: Read the Header
            if (this.state === 'HEADER') {
                if (this.buffer.length < 4) return; // Wait for more data

                // Read the first 4 bytes as a Big Endian Integer (The Length)
                this.needed = this.buffer.readUInt32BE(0);
                
                // Remove the 4 header bytes and switch mode
                this.buffer = this.buffer.subarray(4);
                this.state = 'BODY';
            }

            // STEP B: Read the Body
            if (this.state === 'BODY') {
                if (this.buffer.length < this.needed) return; // Wait for full body

                // Extract exactly 'needed' bytes
                const payload = this.buffer.subarray(0, this.needed);
                
                // Success! We have a full message.
                this.onMessage(payload);

                // Remove the body and reset to wait for next header
                this.buffer = this.buffer.subarray(this.needed);
                this.state = 'HEADER';
                this.needed = 0;
            }
        }
    }

    static pack(data) {
        // Prepare the payload
        const payload = typeof data === 'string' ? Buffer.from(data) : 
                        Buffer.isBuffer(data) ? data : 
                        Buffer.from(JSON.stringify(data));

        // Create the 4-byte header
        const header = Buffer.alloc(4);
        header.writeUInt32BE(payload.length, 0);
        
        // Glue them together: [HEADER][PAYLOAD]
        return Buffer.concat([header, payload]);
    }
}

// ==========================================================
// 2. THE SOCKET SKIN (Protocol Handler)
// ==========================================================
export default class SocketSkin extends EventEmitter {
    constructor() {
        super();
        this.rooms = new RoomManager();
        this.callbacks = new WeakMap(); 
        
        // We store a parser for each connected socket
        this.parsers = new WeakMap(); 
        
        global.io = this;
    }

    // --- LIFECYCLE ---

    onConnection(socket) {
        // Create a dedicated parser for this specific socket connection
        const parser = new MessageParser((payload) => {
            // This runs whenever the parser finds a full message
            this._handlePacket(socket, payload);
        });
        
        this.parsers.set(socket, parser);

        socket.join = (room) => this.rooms.join(socket, room);
        socket.leave = (room) => this.rooms.leave(socket, room);
        
        this.emit('connection', socket);
    }

    onData(socket, chunk) {
        // Simply feed raw data into the parser
        const parser = this.parsers.get(socket);
        if (parser) {
            parser.parse(chunk);
        }
    }

    onDisconnect(socket) {
        this.rooms.leaveAll(socket);
        this.callbacks.delete(socket);
        this.parsers.delete(socket);
        this.emit('disconnect', socket);
    }

    // --- PACKET ROUTING ---

    _handlePacket(socket, payload) {
        try {
            const packet = JSON.parse(payload.toString());

            // 1. Handle Response (ACK) from Client
            if (packet.ack) {
                const socketCallbacks = this.callbacks.get(socket);
                if (socketCallbacks && socketCallbacks.has(packet.ack)) {
                    const fn = socketCallbacks.get(packet.ack);
                    fn(packet.data);
                    socketCallbacks.delete(packet.ack);
                }
                return;
            }

            // 2. Handle Event from Client
            // Supports { e: 'chat', d: 'msg' } OR { event: 'chat', data: 'msg' }
            const eventName = packet.e || packet.event;
            const eventData = packet.d || packet.data;

            if (eventName) {
                // Check if Client wants an answer (RPC)
                let ackFn = null;
                if (packet.id) {
                    ackFn = (responseData) => {
                        const response = { ack: packet.id, d: responseData };
                        socket.write(MessageParser.pack(response));
                    };
                }

                this.emit(eventName, socket, eventData, ackFn);
            }
        } catch (e) {
            console.error('Protocol Error (Invalid JSON)', e.message);
        }
    }

    // --- PUBLIC API ---

    send(socket, event, data, callback) {
        const packet = { e: event, d: data };

        if (callback) {
            if (!this.callbacks.has(socket)) this.callbacks.set(socket, new Map());
            const id = Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
            packet.id = id;
            this.callbacks.get(socket).set(id, callback);
        }

        // Send using the 4-byte header format
        socket.write(MessageParser.pack(packet));
    }

    to(roomName) {
        return {
            emit: (event, data) => {
                const sockets = this.rooms.getSockets(roomName);
                if (sockets.length > 0) {
                    const packet = MessageParser.pack({ e: event, d: data });
                    for (const s of sockets) {
                        if (!s.destroyed) s.write(packet);
                    }
                }
                
                // Cluster support
                if (process.send) {
                    process.send({ cmd: 'BROADCAST', room: roomName, event, data });
                }
            }
        };
    }

    localTo(roomName, event, data) {
        const sockets = this.rooms.getSockets(roomName);
        if (!sockets.length) return;
        const packet = MessageParser.pack({ e: event, d: data });
        for (const s of sockets) {
            if (!s.destroyed) s.write(packet);
        }
    }
}