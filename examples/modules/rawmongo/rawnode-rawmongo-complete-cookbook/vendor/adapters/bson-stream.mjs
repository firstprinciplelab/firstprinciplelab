'use strict';
import moduleValue from "../bson/src/enterprise/stream/index.js";
export default moduleValue;
export const {
  BsonChunkQueue,
  BsonDecodeStream,
  BsonDocumentFramer,
  BsonEncodeStream,
  createDecodeStream,
  createDocumentFramer,
  createEncodeStream,
  decodeBsonSequence,
  encodeBsonSequence
} = moduleValue;
