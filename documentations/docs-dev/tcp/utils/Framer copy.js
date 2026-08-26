
'use strict';

// src/submodules/tcp/utils/Framer.js
import { Buffer } from 'node:buffer';

const HEADER_SIZE = 4;

export function frameMessage(payload) {
    const payloadBuf = Buffer.isBuffer(payload)
        ? payload
        : Buffer.from(JSON.stringify(payload), 'utf-8');

    const header = Buffer.alloc(HEADER_SIZE);
    header.writeUInt32BE(payloadBuf.length, 0);

    // Returns [Header, Body] to be written
    return [header, payloadBuf];
}

export function unframe(buffer, offset = 0) {
    if (buffer.length < offset + HEADER_SIZE) return null;

    const msgLength = buffer.readUInt32BE(offset);
    const totalSize = HEADER_SIZE + msgLength;

    if (buffer.length >= offset + totalSize) {
        return {
            payload: buffer.subarray(offset + HEADER_SIZE, offset + totalSize),
            length: totalSize
        };
    }
    return null;
}
