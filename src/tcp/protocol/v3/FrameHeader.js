'use strict';

export const V3_MAGIC = 0x524e;
export const V3_VERSION = 3;
export const V3_HEADER_SIZE = 24;

export const V3_KIND = Object.freeze({ JSON: 1, BINARY: 2, CONTROL: 3, STREAM: 4, ERROR: 5 });
export const V3_CODEC = Object.freeze({ JSON: 1, BINARY: 2, TEXT: 3, BSON: 4 });
export const V3_COMPRESSION = Object.freeze({ NONE: 0, DEFLATE: 1 });

export function checksum32(buffer) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < buffer.length; i++) {
    hash ^= buffer[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function encodeV3Header(meta = {}, payload = Buffer.alloc(0)) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const header = Buffer.allocUnsafe(V3_HEADER_SIZE);
  header.writeUInt16BE(V3_MAGIC, 0);
  header.writeUInt8(V3_VERSION, 2);
  header.writeUInt8(meta.kind || V3_KIND.JSON, 3);
  header.writeUInt16BE(meta.flags || 0, 4);
  header.writeUInt8(meta.codec || V3_CODEC.JSON, 6);
  header.writeUInt8(meta.compression || V3_COMPRESSION.NONE, 7);
  header.writeUInt32BE((meta.streamId || 0) >>> 0, 8);
  header.writeUInt32BE((meta.messageId || 0) >>> 0, 12);
  header.writeUInt32BE(body.length >>> 0, 16);
  header.writeUInt32BE(meta.checksum === false ? 0 : checksum32(body), 20);
  return header;
}

export function decodeV3Header(header) {
  if (!header || header.length < V3_HEADER_SIZE) throw new Error('V3_HEADER_INCOMPLETE');
  if (header.readUInt16BE(0) !== V3_MAGIC) throw new Error('V3_BAD_MAGIC');
  if (header.readUInt8(2) !== V3_VERSION) throw new Error('V3_BAD_VERSION');
  return {
    version: V3_VERSION,
    kind: header.readUInt8(3),
    flags: header.readUInt16BE(4),
    codec: header.readUInt8(6),
    compression: header.readUInt8(7),
    streamId: header.readUInt32BE(8),
    messageId: header.readUInt32BE(12),
    payloadLength: header.readUInt32BE(16),
    checksum: header.readUInt32BE(20),
  };
}
