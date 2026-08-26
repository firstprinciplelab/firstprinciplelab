export { RawMongoBsonCodec, WireMessage, type RawMongoLimits, type RawMongoOpMsgOptions } from './index.js';
export function crc32c(input: Uint8Array | readonly Uint8Array[]): number;
export function updateCrc32c(crc: number, input: Uint8Array): number;
export const CRC32C_TABLE: Uint32Array;
export const OP_MSG: 2013;
export const FLAG_CHECKSUM_PRESENT: number;
export const FLAG_MORE_TO_COME: number;
export const FLAG_EXHAUST_ALLOWED: number;
