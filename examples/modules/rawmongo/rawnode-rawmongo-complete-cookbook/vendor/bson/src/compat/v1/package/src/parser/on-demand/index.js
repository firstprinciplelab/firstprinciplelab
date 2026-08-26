const { ByteUtils }  = require('../../utils/byte-utils');
const { NumberUtils }  = require('../../utils/number-utils');
const { parseToElements }  = require('./parse-to-elements');

const onDemand = Object.create(null);

onDemand.parseToElements = parseToElements;
onDemand.ByteUtils = ByteUtils;
onDemand.NumberUtils = NumberUtils;

Object.freeze(onDemand);

module.exports = { onDemand };
