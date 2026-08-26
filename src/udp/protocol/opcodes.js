'use strict';

// src/udp/protocol/opcodes.js

// IMPORTANT: Keep existing numeric codes stable for backwards compatibility.
export const PACKET_TYPES = {
  HANDSHAKE: 0x01,   // Connection request / handshake frames
  HEARTBEAT: 0x02,   // Ping/Pong keep-alive
  RELIABLE:  0x03,   // Data requiring ACK
  UNRELIABLE:0x04,   // Fire-and-forget data
  ACK:       0x05,   // Acknowledgment packet (may include SACK mask)
  FRAGMENT:  0x06    // This packet contains a partial chunk
};

export const HEADER_SIZE = 5; // Fixed 5-byte header: [type|seq|ack]

// Safe default: data bytes per UDP datagram (not counting our header)
export const MAX_CHUNK_SIZE = 1024;

// Protocol extensions / helpers (backwards compatible)
export const FRAGMENT_HEADER_SIZE = 4; // fragId:u16, index:u8, total:u8
export const ACK_MASK_SIZE = 4;        // u32 bitmask for selective ACK (SACK)
export const ACK_PACKET_SIZE = HEADER_SIZE + ACK_MASK_SIZE;

// Handshake v1 (cookie) constants (optional, router-level)
export const HANDSHAKE_VERSION = 1;
export const HANDSHAKE_NONCE_SIZE = 8;
export const COOKIE_SIZE = 8;

// Reasonable operational defaults for enterprise use
export const DEFAULTS = {
  // Peer / reliability
  maxChunkSize: MAX_CHUNK_SIZE,
  maxMessageSize: 256 * 1024,     // bytes (prevents memory bombs)
  maxPending: 256,                // in-flight reliable packets
  maxQueue: 2048,                 // queued outbound messages
  maxRetries: 8,
  initialRto: 200,                // ms
  minRto: 60,
  maxRto: 2000,
  ackDelay: 15,                   // ms (ACK coalescing)
  reorderWindow: 64,              // packets

  // Reassembly
  reassemblyTimeout: 5000,        // ms
  maxReassemblyBuckets: 128,
  maxReassemblyParts: 256,
  maxReassemblyBytes: 256 * 1024, // bytes per message

  // Sessions
  sessionIdleTimeout: 60 * 1000   // ms
};
