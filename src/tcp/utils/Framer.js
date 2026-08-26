'use strict';

import { Buffer } from 'node:buffer';
import { TcpProtocolError } from '../errors/TcpError.js';

export const HEADER_SIZE = 5;
export const FRAME_TYPE = Object.freeze({
  JSON: 1,
  BINARY: 2,
  CONTROL: 3,
  COMPRESSED_JSON: 4,
  STREAM: 5,
  ERROR: 6,
});

export function isKnownFrameType(type) { return Object.values(FRAME_TYPE).includes(Number(type)); }

export function frameMessage(payload, type = FRAME_TYPE.JSON) {
  const isBuffer = Buffer.isBuffer(payload);
  const hasExplicitType = arguments.length >= 2;
  const actualType = isBuffer && !hasExplicitType ? FRAME_TYPE.BINARY : Number(type);
  if (!isKnownFrameType(actualType)) throw new TcpProtocolError(`Unknown frame type: ${actualType}`, { code: 'TCP_UNKNOWN_FRAME_TYPE' });
  const body = isBuffer ? payload : Buffer.from(JSON.stringify(payload), 'utf8');
  if (body.length > 0xffffffff) throw new TcpProtocolError('Frame payload exceeds UInt32 length', { code: 'TCP_FRAME_LENGTH_OVERFLOW' });
  const header = Buffer.allocUnsafe(HEADER_SIZE);
  header.writeUInt32BE(body.length, 0);
  header.writeUInt8(actualType, 4);
  return [header, body];
}

export function unframe(buffer, offset = 0, options = {}) {
  if (!buffer || buffer.length < offset + HEADER_SIZE) return null;
  const msgLength = buffer.readUInt32BE(offset);
  const type = buffer.readUInt8(offset + 4);
  const maxFrameSize = Number.isFinite(options.maxFrameSize) ? options.maxFrameSize : Infinity;
  if (msgLength > maxFrameSize) throw new TcpProtocolError(`Frame too large: ${msgLength}`, { code: 'TCP_FRAME_TOO_LARGE', meta: { msgLength, maxFrameSize } });
  if (!isKnownFrameType(type)) throw new TcpProtocolError(`Unknown frame type: ${type}`, { code: 'TCP_UNKNOWN_FRAME_TYPE', meta: { type } });
  const totalSize = HEADER_SIZE + msgLength;
  if (buffer.length < offset + totalSize) return null;
  return { payload: buffer.subarray(offset + HEADER_SIZE, offset + totalSize), type, length: totalSize };
}
