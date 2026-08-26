"use strict";
const { FakeProvider } = require('./FakeProvider.cjs');
const { PhoneFake } = require('./PhoneFake.cjs');
function createPhoneFake(options = {}) { return new PhoneFake(options); }
module.exports = { FakeProvider, PhoneFake, createPhoneFake };
