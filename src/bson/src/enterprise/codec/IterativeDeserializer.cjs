'use strict';
const { internalDeserialize } = require('../../parser/deserializer.js');
function internalDeserializeIterative(input, options = {}, isArray = false) {
  return internalDeserialize(input, options, isArray);
}
module.exports = { internalDeserialize, internalDeserializeIterative, iterativeDeserialize: internalDeserializeIterative };
