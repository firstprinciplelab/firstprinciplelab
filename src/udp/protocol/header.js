'use strict';

// src/udp/protocol/header.js
import { HEADER_SIZE } from './opcodes.js';

/**
 * Writes the protocol header into an existing Buffer.
 * @param {Buffer} buffer - The target buffer (must be allocated already)
 * @param {number} type - Packet Type (0x01 - 0x05)
 * @param {number} seq - Sequence Number (UInt16)
 * @param {number} ack - Acknowledgment Number (UInt16)
 * @returns {Buffer} The buffer with the header written
 */
export function writeHeader(buffer, type, seq = 0, ack = 0) {
  // Byte 0: Packet Type
  buffer.writeUInt8(type, 0);

  // Byte 1-2: Sequence Number (Big Endian)
  buffer.writeUInt16BE(seq, 1);

  // Byte 3-4: Ack Number (Big Endian)
  buffer.writeUInt16BE(ack, 3);

  return buffer;
}

/**
 * Parses the protocol header from a received Buffer.
 * @param {Buffer} buffer - The raw received buffer
 * @returns {Object|null} The parsed header or null if invalid
 */
export function readHeader(buffer) {
  if (buffer.length < HEADER_SIZE) {
    return null; // Packet too small to contain a header
  }

  return {
    type: buffer.readUInt8(0),
    seq: buffer.readUInt16BE(1),
    ack: buffer.readUInt16BE(3),
    // Helper to slice off the header and get just the data
    payload: buffer.subarray(HEADER_SIZE)
  };
}
