'use strict';

const { BsonChunkQueue } = require('./BsonChunkQueue');
const { BsonDocumentFramer } = require('./BsonDocumentFramer');
const { BsonDecodeStream } = require('./BsonDecodeStream');
const { BsonEncodeStream } = require('./BsonEncodeStream');
const {
  decodeBsonSequence: decodeBsonSequenceWithRuntime,
  encodeBsonSequence: encodeBsonSequenceWithRuntime,
} = require('./sequence');

function defaultRuntime() {
  // Lazy root lookup avoids an eager circular dependency while keeping this
  // subpath's convenience functions consistent with the package root API.
  return require('../../../index.cjs').defaultRuntime;
}

function createDocumentFramer(options = {}) {
  return new BsonDocumentFramer(options);
}

function createDecodeStream(options = {}) {
  return new BsonDecodeStream(defaultRuntime(), options);
}

function createEncodeStream(options = {}) {
  return new BsonEncodeStream(defaultRuntime(), options);
}

function decodeBsonSequence(runtimeOrSource, sourceOrOptions = {}, maybeOptions = {}) {
  if (runtimeOrSource && typeof runtimeOrSource.deserialize === 'function') {
    return decodeBsonSequenceWithRuntime(runtimeOrSource, sourceOrOptions, maybeOptions);
  }
  return decodeBsonSequenceWithRuntime(defaultRuntime(), runtimeOrSource, sourceOrOptions);
}

function encodeBsonSequence(runtimeOrSource, sourceOrOptions = {}, maybeOptions = {}) {
  if (runtimeOrSource && typeof runtimeOrSource.serialize === 'function') {
    return encodeBsonSequenceWithRuntime(runtimeOrSource, sourceOrOptions, maybeOptions);
  }
  return encodeBsonSequenceWithRuntime(defaultRuntime(), runtimeOrSource, sourceOrOptions);
}

module.exports = {
  BsonChunkQueue,
  BsonDocumentFramer,
  BsonDecodeStream,
  BsonEncodeStream,
  createDocumentFramer,
  createDecodeStream,
  createEncodeStream,
  decodeBsonSequence,
  encodeBsonSequence,
};
