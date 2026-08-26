'use strict';

const POLY = 0x82f63b78;
const TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let crc = i;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? POLY : 0);
  TABLE[i] = crc >>> 0;
}

export function crc32c(input, seed = 0) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  let crc = (~seed) >>> 0;
  for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (~crc) >>> 0;
}
export default crc32c;
