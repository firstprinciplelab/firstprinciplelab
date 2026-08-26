import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

export class WebSocketServer extends EventEmitter {
  constructor(app) {
    super();
    this.app = app;
    this.clients = new Set();
  }

  /**
   * Handle the HTTP Upgrade event to switch protocols.
   */
  handleUpgrade(req, socket, head) {
    const key = req.headers['sec-websocket-key'];
    
    // 1. Handshake: Accept the upgrade
    const digest = createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');

    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${digest}`
    ];

    socket.write(headers.join('\r\n') + '\r\n\r\n');

    // 2. Register Client
    const client = { id: Date.now(), socket };
    this.clients.add(client);
    
    // 3. Listen for Raw Frames
    socket.on('data', (buffer) => this.parseFrame(socket, buffer, client));
    socket.on('end', () => this.clients.delete(client));
    
    this.emit('connection', client);
  }

  /**
   * Parse Raw WebSocket Frames (RFC 6455)
   */
  parseFrame(socket, buffer, client) {
    // Byte 0: FIN, Opcode
    const firstByte = buffer.readUInt8(0);
    const opCode = firstByte & 0x0F;
    
    // Opcode 8 = Close
    if (opCode === 0x8) {
        this.clients.delete(client);
        return socket.end();
    }

    // Byte 1: Mask, Payload Length
    const secondByte = buffer.readUInt8(1);
    const isMasked = Boolean((secondByte >>> 7) & 0x1);
    let payloadLength = secondByte & 0x7F;
    
    let currentOffset = 2;
    
    if (payloadLength === 126) {
        payloadLength = buffer.readUInt16BE(2);
        currentOffset += 2;
    } else if (payloadLength === 127) {
        // We ignore huge frames for this demo
        return;
    }

    const maskingKey = buffer.subarray(currentOffset, currentOffset + 4);
    currentOffset += 4;
    
    const payload = buffer.subarray(currentOffset, currentOffset + payloadLength);
    
    // Unmask
    const unmasked = Buffer.alloc(payload.length);
    for (let i = 0; i < payload.length; i++) {
        unmasked[i] = payload[i] ^ maskingKey[i % 4];
    }

    // Emit Message
    this.emit('message', unmasked.toString(), client);
  }

  /**
   * Send a message to a client
   */
  send(client, message) {
    const msgBuf = Buffer.from(message);
    const size = msgBuf.length;
    
    let header;
    if (size <= 125) {
        header = Buffer.from([0x81, size]);
    } else if (size <= 65535) {
        const len = Buffer.alloc(2);
        len.writeUInt16BE(size);
        header = Buffer.concat([Buffer.from([0x81, 126]), len]);
    }
    
    client.socket.write(Buffer.concat([header, msgBuf]));
  }

  broadcast(message) {
    for (const client of this.clients) {
        if (client.socket.writable) {
            this.send(client, message);
        }
    }
  }
}


