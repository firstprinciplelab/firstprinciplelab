import { Buffer } from 'node:buffer';

// Header: 4 bytes (Length) + 1 byte (Type) = 5 bytes
const HEADER_SIZE = 5; 

export const FRAME_TYPE = {
    JSON: 1,
    BINARY: 2
};

export function frameMessage(payload, type = FRAME_TYPE.JSON) {
    const payloadBuf = Buffer.isBuffer(payload)
        ? payload
        : Buffer.from(JSON.stringify(payload), 'utf-8');

    // If buffer passed but no type specified, assume BINARY, else JSON
    const actualType = (type === FRAME_TYPE.JSON && Buffer.isBuffer(payload)) 
        ? FRAME_TYPE.BINARY 
        : type;

    const header = Buffer.alloc(HEADER_SIZE);
    
    // 1. Write Length (4 bytes)
    header.writeUInt32BE(payloadBuf.length, 0);
    
    // 2. Write Type (1 byte)
    header.writeUInt8(actualType, 4); 

    return [header, payloadBuf];
}

export function unframe(buffer, offset = 0) {
    if (buffer.length < offset + HEADER_SIZE) return null;

    // 1. Read Length
    const msgLength = buffer.readUInt32BE(offset);
    
    // 2. Read Type
    const msgType = buffer.readUInt8(offset + 4);

    const totalSize = HEADER_SIZE + msgLength;

    if (buffer.length >= offset + totalSize) {
        return {
            payload: buffer.subarray(offset + HEADER_SIZE, offset + totalSize),
            type: msgType, // 👈 Now SocketSkin can see this!
            length: totalSize
        };
    }
    return null;
}