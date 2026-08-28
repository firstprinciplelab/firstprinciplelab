'use strict';

// src/redis/utils/encoders.js
//
// Compatibility wrapper.
// The canonical implementation lives in ../core/encoders.js.
// Do not add encoder logic here; re-export only to prevent source-of-truth drift.

export {
  RespEncoderError,

  createCommandEncoder,

  encodeCommand,
  encodeCommandBuffer,
  encodeCommandParts,

  encodePipeline,
  encodePipelineBuffer,

  encodePublish,
  encodePublishBuffer,
  encodePublishCommandBuffer,

  enableEncoderMetrics,
  encoderMetrics,
  resetEncoderMetrics,
  clearEncoderCaches,
  encoderSnapshot,
} from '../core/encoders.js';
