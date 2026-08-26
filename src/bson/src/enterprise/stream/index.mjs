import api from './index.js';
export default api;
export const {
  BsonChunkQueue, BsonDocumentFramer, BsonDecodeStream, BsonEncodeStream,
  createDocumentFramer, createDecodeStream, createEncodeStream,
  decodeBsonSequence, encodeBsonSequence,
} = api;
