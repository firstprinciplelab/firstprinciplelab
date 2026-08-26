const { Binary, UUID } = require("./src/binary");
const { Code } = require("./src/code");
const { DBRef } = require("./src/db-ref");
const { Decimal128 } = require("./src/decimal128");
const { Double } = require("./src/double");
const { Int32 } = require("./src/int-32");
const { Long } = require("./src/long");
const { MaxKey } = require("./src/max-key");
const { MinKey } = require("./src/min-key");
const { ObjectId } = require("./src/object-id");
const { internalCalculateObjectSize } = require("./src/parser/calculate-size");
const { internalDeserialize } = require("./src/parser/deserializer");
const { serializeInto } = require("./src/parser/serializer");
const { BSONRegExp } = require("./src/regexp");
const { BSONSymbol } = require("./src/symbol");
const { Timestamp } = require("./src/timestamp");
const { ByteUtils } = require("./src/utils/byte-utils");
const { NumberUtils } = require("./src/utils/number-utils");
const { BSONValue } = require("./src/bson-value");
const { BSONError, BSONVersionError, BSONRuntimeError, BSONOffsetError } = require("./src/error");
const { BSONType } = require("./src/constants");
const { onDemand } = require("./src/parser/on-demand/index");
const { EJSON } = require("./src/extented-json");

// Default max size for serialization
const MAXSIZE = 1024 * 1024 * 17;

// Current internal temporary serialization buffer
let buffer = ByteUtils.allocate(MAXSIZE);

/**
 * Sets the size of the internal serialization buffer.
 *
 * @param {number} size - The desired size in bytes for the internal serialization buffer.
 * @public
 */
function setInternalBufferSize(size) {
    if (buffer.length < size) {
        buffer = ByteUtils.allocate(size);
    }
}

/**
 * Serialize a JavaScript object into BSON.
 *
 * @param {Object} object - The JavaScript object to serialize.
 * @param {Object} [options={}] - Serialization options.
 * @returns {Uint8Array} A Uint8Array containing the serialized BSON.
 * @public
 */
function serialize(object, options = {}) {
    const checkKeys = typeof options.checkKeys === "boolean" ? options.checkKeys : false;
    const serializeFunctions = typeof options.serializeFunctions === "boolean" ? options.serializeFunctions : false;
    const ignoreUndefined = typeof options.ignoreUndefined === "boolean" ? options.ignoreUndefined : true;
    const minInternalBufferSize =
        typeof options.minInternalBufferSize === "number" ? options.minInternalBufferSize : MAXSIZE;

    if (buffer.length < minInternalBufferSize) {
        buffer = ByteUtils.allocate(minInternalBufferSize);
    }

    const serializationIndex = serializeInto(
        buffer,
        object,
        checkKeys,
        0,
        0,
        serializeFunctions,
        ignoreUndefined,
        null
    );

    const finishedBuffer = ByteUtils.allocateUnsafe(serializationIndex);
    finishedBuffer.set(buffer.subarray(0, serializationIndex), 0);

    return finishedBuffer;
}

/**
 * Serialize a JavaScript object using a pre-allocated buffer and index,
 * useful when pre-allocating space for serialization.
 *
 * @param {Object} object - The JavaScript object to serialize.
 * @param {Uint8Array} finalBuffer - The pre-allocated buffer for the serialized BSON.
 * @param {Object} [options={}] - Serialization options.
 * @returns {number} The index pointing to the last written byte in the finalBuffer.
 * @public
 */
function serializeWithBufferAndIndex(object, finalBuffer, options = {}) {
    const checkKeys = typeof options.checkKeys === "boolean" ? options.checkKeys : false;
    const serializeFunctions = typeof options.serializeFunctions === "boolean" ? options.serializeFunctions : false;
    const ignoreUndefined = typeof options.ignoreUndefined === "boolean" ? options.ignoreUndefined : true;
    const startIndex = typeof options.index === "number" ? options.index : 0;

    const serializationIndex = serializeInto(
        buffer,
        object,
        checkKeys,
        0,
        0,
        serializeFunctions,
        ignoreUndefined,
        null
    );

    finalBuffer.set(buffer.subarray(0, serializationIndex), startIndex);

    return startIndex + serializationIndex - 1;
}

/**
 * Deserialize BSON data into a JavaScript object.
 *
 * @param {Uint8Array} bufferInput - The buffer containing the serialized BSON documents.
 * @param {Object} [options={}] - Deserialization options.
 * @returns {Object} The deserialized JavaScript object.
 * @public
 */
function deserialize(bufferInput, options = {}) {
    return internalDeserialize(ByteUtils.toLocalBufferType(bufferInput), options);
}

/**
 * Calculate the BSON size (in bytes) of a JavaScript object.
 *
 * @param {Object} object - The JavaScript object for which to calculate BSON size.
 * @param {Object} [options={}] - Options like serializeFunctions and ignoreUndefined.
 * @returns {number} The BSON size in bytes.
 * @public
 */
function calculateObjectSize(object, options = {}) {
    const serializeFunctions = typeof options.serializeFunctions === "boolean" ? options.serializeFunctions : false;
    const ignoreUndefined = typeof options.ignoreUndefined === "boolean" ? options.ignoreUndefined : true;

    return internalCalculateObjectSize(object, serializeFunctions, ignoreUndefined);
}

/**
 * Deserialize stream data as BSON documents.
 *
 * @param {Uint8Array|ArrayBuffer} data - The buffer containing the serialized BSON documents.
 * @param {number} startIndex - The starting index in the buffer for deserialization.
 * @param {number} numberOfDocuments - Number of documents to deserialize.
 * @param {Array} documents - An array to store the deserialized documents.
 * @param {number} docStartIndex - The starting index in the documents array.
 * @param {Object} options - Additional deserialization options.
 * @returns {number} The next index in the buffer after deserializing the documents.
 * @public
 */
function deserializeStream(data, startIndex, numberOfDocuments, documents, docStartIndex, options) {
    const internalOptions = Object.assign({ allowObjectSmallerThanBufferSize: true, index: 0 }, options);
    const bufferData = ByteUtils.toLocalBufferType(data);

    let index = startIndex;
    for (let i = 0; i < numberOfDocuments; i++) {
        const size = NumberUtils.getInt32LE(bufferData, index);
        internalOptions.index = index;
        documents[docStartIndex + i] = internalDeserialize(bufferData, internalOptions);
        index = index + size;
    }

    return index;
}
module.exports = {
    BSONValue,
    BSONError,
    BSONVersionError,
    BSONRuntimeError,
    BSONOffsetError,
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
    serializeWithBufferAndIndex,
    deserialize,
    calculateObjectSize,
    setInternalBufferSize,
    deserializeStream,
    serializeInto,
    ByteUtils,
    NumberUtils,
    BSONType,
    EJSON,
    onDemand,
};
