'use strict';
const codec = require('../../parser/serializer.js');
module.exports = {
  ...codec,
  iterativeSerialize: codec.serializeDocument,
  internalSerializeIterative: codec.serializeDocument,
};
