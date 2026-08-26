'use strict';

const { Binary, UUID, validateBinaryVector } = require('./binary');
const { Code } = require('./code');
const { DBRef } = require('./db-ref');
const { Decimal128 } = require('./decimal128');
const { Double } = require('./double');
const { Int32 } = require('./int-32');
const { Long } = require('./long');
const { MaxKey } = require('./max-key');
const { MinKey } = require('./min-key');
const { ObjectId } = require('./object-id');
const { BSONRegExp } = require('./regexp');
const { BSONSymbol } = require('./symbol');
const { Timestamp } = require('./timestamp');
const { ByteUtils } = require('./utils/byte-utils');
const { NumberUtils } = require('./utils/number-utils');
const { BSONValue } = require('./bson-value');
const { BSONError, BSONVersionError, BSONRuntimeError, BSONOffsetError } = require('./error');
const { BSONType } = require('./constants');
const constants = require('./constants');
const { onDemand } = require('./parser/on-demand/index');
const { EJSON } = require('./extented-json');
const { serializeInto, serializeDocument } = require('./parser/serializer');
const { createBSON, BsonRuntime } = require('./enterprise/foundation/BsonRuntime');
const { ByteArena, BufferLease, BsonBufferLease } = require('./enterprise/memory/ByteArena');
const { BsonDocumentView } = require('./enterprise/document/BsonDocumentView');
const { BsonElementView } = require('./enterprise/document/BsonElementView');
const { BsonArrayView } = require('./enterprise/document/BsonArrayView');
const { BsonMetrics } = require('./enterprise/observability/BsonMetrics');
const { BsonHealth } = require('./enterprise/observability/BsonHealth');
const { EncoderBuilder } = require('./enterprise/fluent/EncoderBuilder');
const { DecoderBuilder } = require('./enterprise/fluent/DecoderBuilder');
const { BsonDocumentFramer } = require('./enterprise/stream/BsonDocumentFramer');
const { BsonDecodeStream } = require('./enterprise/stream/BsonDecodeStream');
const { BsonEncodeStream } = require('./enterprise/stream/BsonEncodeStream');
const { decodeBsonSequence: decodeBsonSequenceWithRuntime, encodeBsonSequence: encodeBsonSequenceWithRuntime } = require('./enterprise/stream/sequence');
const { RawMongoBsonCodec, WireMessage } = require('./enterprise/integrations/rawmongo/RawMongoBsonCodec');
const { BSON_PROFILES, resolveBsonProfile } = require('./enterprise/compatibility/CompatibilityProfile');
const enterpriseErrors = require('./enterprise/errors');

const defaultRuntime = createBSON({ profile: process.env.BSON_PROFILE || 'compat' });

function serialize(object, options = {}) { return defaultRuntime.serialize(object, options); }
function serializeLeased(object, options = {}) { return defaultRuntime.serializeLeased(object, options); }
function encode(object, options = {}) { return defaultRuntime.encode(object, options); }
function encodeLeased(object, options = {}) { return defaultRuntime.encodeLeased(object, options); }
function serializeWithBufferAndIndex(object, finalBuffer, options = {}) {
  return defaultRuntime.serializeWithBufferAndIndex(object, finalBuffer, options);
}
function serializeIntoBuffer(object, finalBuffer, options = {}) {
  return defaultRuntime.serializeIntoBuffer(object, finalBuffer, options);
}
function encodeInto(object, finalBuffer, options = {}) {
  return defaultRuntime.encodeInto(object, finalBuffer, options);
}
function deserialize(bufferInput, options = {}) { return defaultRuntime.deserialize(bufferInput, options); }
function decode(bufferInput, options = {}) { return defaultRuntime.decode(bufferInput, options); }
function calculateObjectSize(object, options = {}) { return defaultRuntime.calculateObjectSize(object, options); }
function sizeOf(object, options = {}) { return defaultRuntime.sizeOf(object, options); }
function setInternalBufferSize(size) { return defaultRuntime.setInternalBufferSize(size); }
function deserializeStream(data, startIndex, numberOfDocuments, documents, docStartIndex, options) {
  return defaultRuntime.deserializeStream(data, startIndex, numberOfDocuments, documents, docStartIndex, options);
}
function serializeAsync(object, options = {}) { return defaultRuntime.serializeAsync(object, options); }
function deserializeAsync(input, options = {}) { return defaultRuntime.deserializeAsync(input, options); }
function encoder(options = {}) { return defaultRuntime.encoder(options); }
function decoder(options = {}) { return defaultRuntime.decoder(options); }
function view(input, options = {}) { return defaultRuntime.view(input, options); }
function inspect(input, options = {}) { return defaultRuntime.inspect(input, options); }
function createEncodeStream(options = {}) { return new BsonEncodeStream(defaultRuntime, options); }
function createDecodeStream(options = {}) { return new BsonDecodeStream(defaultRuntime, options); }
function createDocumentFramer(options = {}) { return new BsonDocumentFramer(options); }
function createRawMongoCodec(options = {}) { return new RawMongoBsonCodec(defaultRuntime, options); }
function decodeBsonSequence(runtimeOrSource, sourceOrOptions = {}, maybeOptions = {}) {
  if (runtimeOrSource && typeof runtimeOrSource.deserialize === 'function') {
    return decodeBsonSequenceWithRuntime(runtimeOrSource, sourceOrOptions, maybeOptions);
  }
  return decodeBsonSequenceWithRuntime(defaultRuntime, runtimeOrSource, sourceOrOptions);
}
function encodeBsonSequence(runtimeOrSource, sourceOrOptions = {}, maybeOptions = {}) {
  if (runtimeOrSource && typeof runtimeOrSource.serialize === 'function') {
    return encodeBsonSequenceWithRuntime(runtimeOrSource, sourceOrOptions, maybeOptions);
  }
  return encodeBsonSequenceWithRuntime(defaultRuntime, runtimeOrSource, sourceOrOptions);
}

const api = {
  BSONValue,
  BSONError,
  BSONVersionError,
  BSONRuntimeError,
  BSONOffsetError,
  ...enterpriseErrors,
  Code,
  BSONSymbol,
  DBRef,
  Binary,
  ObjectId,
  UUID,
  Long,
  Timestamp,
  Double,
  Int32,
  MinKey,
  MaxKey,
  BSONRegExp,
  Decimal128,
  serialize,
  serializeLeased,
  encode,
  encodeLeased,
  serializeAsync,
  serializeWithBufferAndIndex,
  serializeIntoBuffer,
  encodeInto,
  deserialize,
  decode,
  deserializeAsync,
  calculateObjectSize,
  sizeOf,
  setInternalBufferSize,
  deserializeStream,
  serializeInto,
  serializeDocument,
  ByteUtils,
  NumberUtils,
  BSONType,
  EJSON,
  onDemand,
  constants,
  createBSON,
  BsonRuntime,
  defaultRuntime,
  encoder,
  decoder,
  view,
  inspect,
  ByteArena,
  BufferLease,
  BsonBufferLease,
  BsonDocumentView,
  BsonArrayView,
  BsonElementView,
  BsonMetrics,
  BsonHealth,
  EncoderBuilder,
  DecoderBuilder,
  BsonDocumentFramer,
  BsonDecodeStream,
  BsonEncodeStream,
  createDocumentFramer,
  createDecodeStream,
  createEncodeStream,
  decodeBsonSequence,
  encodeBsonSequence,
  RawMongoBsonCodec,
  WireMessage,
  createRawMongoCodec,
  BSON_PROFILES,
  resolveBsonProfile,
  validateBinaryVector,
};

module.exports = api;
