'use strict';
import { encodeV3Header } from './FrameHeader.js';
export function frameV3(payload, meta = {}) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  return [encodeV3Header(meta, body), body];
}
export default frameV3;
