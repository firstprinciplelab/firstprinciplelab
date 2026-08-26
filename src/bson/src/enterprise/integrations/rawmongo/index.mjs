import api from './index.js';
export default api;
export const {
  RawMongoBsonCodec, WireMessage, OP_MSG, FLAG_CHECKSUM_PRESENT,
  FLAG_MORE_TO_COME, FLAG_EXHAUST_ALLOWED, crc32c, updateCrc32c,
} = api;
