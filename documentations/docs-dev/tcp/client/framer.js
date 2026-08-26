'use strict';

// src/client/framer.js
export class MessageParser {
    constructor(onMessage) {
        this.onMessage = onMessage;
        this.buffer = Buffer.alloc(0); // Internal buffer
        this.needed = 0;               // Bytes needed for current packet
        this.state = 'HEADER';         // 'HEADER' or 'BODY'
    }

    /**
     * Feeds raw TCP chunks into the parser.
     * Handles sticky packets and split packets automatically.
     */
    parse(chunk) {
        // 1. Append new data
        this.buffer = Buffer.concat([this.buffer, chunk]);

        // 2. Loop until we run out of complete messages
        while (true) {
            if (this.state === 'HEADER') {
                // We need 4 bytes for the length header
                if (this.buffer.length < 4) return; // Wait for more data

                // Read length (UInt32 Big Endian)
                this.needed = this.buffer.readUInt32BE(0);
                
                // Cut off the header
                this.buffer = this.buffer.subarray(4);
                this.state = 'BODY';
            }

            if (this.state === 'BODY') {
                // Do we have the full body yet?
                if (this.buffer.length < this.needed) return; // Wait for more data

                // Extract Payload
                const payload = this.buffer.subarray(0, this.needed);
                
                // Emit
                this.onMessage(payload);

                // Advance Buffer
                this.buffer = this.buffer.subarray(this.needed);
                this.state = 'HEADER';
                this.needed = 0;
            }
        }
    }

    /**
     * Packs data for sending: [Length(4)][Payload]
     */
    static pack(data) {
        const payload = Buffer.from(JSON.stringify(data));
        const header = Buffer.alloc(4);
        header.writeUInt32BE(payload.length, 0);
        return Buffer.concat([header, payload]);
    }
}