'use strict';

const { onDemand } = require('../../parser/on-demand/index.js');

module.exports = {
  onDemand,
  parseToElements: onDemand.parseToElements,
  ByteUtils: onDemand.ByteUtils,
  NumberUtils: onDemand.NumberUtils,
};
