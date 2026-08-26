'use strict';

// src/submodules/tcp/utils/Framer.js
import { Buffer } from 'node:buffer';

// Header: 4 bytes (Length) + 1 byte (Type) = 5 bytes
export const HEADER_SIZE = 5;

export const FRAME_TYPE = {
  JSON: 1,
  BINARY: 2,
  CONTROL: 3
};

/**
 * Builds [header, body] WITHOUT Buffer.concat (call socket.write twice).
 * If payload is a Buffer and caller didn't explicitly request CONTROL, it becomes BINARY.
 */
export function frameMessage(payload, type = FRAME_TYPE.JSON) {
  const isBuf = Buffer.isBuffer(payload);

  const actualType =
    isBuf && type === FRAME_TYPE.JSON ? FRAME_TYPE.BINARY : type;

  const payloadBuf = isBuf
    ? payload
    : Buffer.from(JSON.stringify(payload), 'utf-8');

  const header = Buffer.alloc(HEADER_SIZE);
  header.writeUInt32BE(payloadBuf.length, 0);
  header.writeUInt8(actualType, 4);

  return [header, payloadBuf];
}

/**
 * Legacy helper: decode one frame from a buffer slice (not streaming).
 * Prefer FrameParser for production.
 */
export function unframe(buffer, offset = 0) {
  if (!buffer || buffer.length < offset + HEADER_SIZE) return null;

  const msgLength = buffer.readUInt32BE(offset);
  const type = buffer.readUInt8(offset + 4);
  const totalSize = HEADER_SIZE + msgLength;

  if (msgLength < 0) return null;
  if (buffer.length < offset + totalSize) return null;

  return {
    payload: buffer.subarray(offset + HEADER_SIZE, offset + totalSize),
    type,
    length: totalSize
  };
}
