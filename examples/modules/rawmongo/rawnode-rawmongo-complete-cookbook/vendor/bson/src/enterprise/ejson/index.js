'use strict';

const { EJSON } = require('../../extented-json.js');

module.exports = {
  EJSON,
  parse: EJSON.parse,
  stringify: EJSON.stringify,
  serialize: EJSON.serialize,
  deserialize: EJSON.deserialize,
};
