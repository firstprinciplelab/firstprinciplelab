'use strict';

// CRC-32C (Castagnoli), reflected polynomial 0x82F63B78.
// The table is generated once at module load and shared by all codecs.
const TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index++) {
  let value = index;
  for (let bit = 0; bit < 8; bit++) {
    value = (value >>> 1) ^ ((value & 1) ? 0x82f63b78 : 0);
  }
  TABLE[index] = value >>> 0;
}

function updateCrc32c(crc, bytes) {
  let value = crc >>> 0;
  for (let index = 0; index < bytes.byteLength; index++) {
    value = TABLE[(value ^ bytes[index]) & 0xff] ^ (value >>> 8);
  }
  return value >>> 0;
}

function crc32c(input) {
  const parts = Array.isArray(input) ? input : [input];
  let crc = 0xffffffff;
  for (const part of parts) {
    if (!(part instanceof Uint8Array)) {
      throw new TypeError('CRC-32C input must contain Uint8Array or Buffer values');
    }
    crc = updateCrc32c(crc, part);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

module.exports = { crc32c, updateCrc32c, CRC32C_TABLE: TABLE };
