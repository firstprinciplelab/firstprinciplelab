const { BSONError }  = require('./error');

let TextDecoderFatal;
let TextDecoderNonFatal;

/**
 * Determines if the passed in bytes are valid UTF-8.
 * @param {Uint8Array} buffer - An array of 8-bit bytes.
 * @param {number} start - The index to start validating.
 * @param {number} end - The index to end validating.
 * @param {boolean} fatal - Whether to use fatal decoding mode.
 * @returns {string}
 */
function parseUtf8(buffer, start, end, fatal) {
  if (fatal) {
    TextDecoderFatal ??= new TextDecoder('utf8', { fatal: true });
    try {
      return TextDecoderFatal.decode(buffer.subarray(start, end));
    } catch (cause) {
      throw new BSONError('Invalid UTF-8 string in BSON document', { cause });
    }
  }
  TextDecoderNonFatal ??= new TextDecoder('utf8', { fatal: false });
  return TextDecoderNonFatal.decode(buffer.subarray(start, end));
}

module.exports = {parseUtf8}
