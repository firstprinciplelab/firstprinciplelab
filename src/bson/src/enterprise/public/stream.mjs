import api from '../stream/index.js';
export const {
  BsonChunkQueue, BsonDocumentFramer, BsonDecodeStream, BsonEncodeStream,
  createDocumentFramer, createDecodeStream, createEncodeStream,
  decodeBsonSequence, encodeBsonSequence,
} = api;
export default api;
