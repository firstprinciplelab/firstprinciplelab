'use strict';
export const V3_FLAGS = Object.freeze({
  NONE: 0,
  COMPRESSED: 1 << 0,
  END_STREAM: 1 << 1,
  ACK_REQUIRED: 1 << 2,
  ACK_RESPONSE: 1 << 3,
  ERROR: 1 << 4,
  CANCELLED: 1 << 5,
});
