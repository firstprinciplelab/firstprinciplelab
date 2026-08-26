'use strict';
const { PhoneServiceProvider, PhoneDoctorCommand, PhoneProvidersCommand } = require('./src/PhoneServiceProvider.cjs');
const { PhoneFacade } = require('./src/PhoneFacade.cjs');
module.exports = {
  PhoneServiceProvider,
  PhoneFacade,
  PhoneFacadeBase: PhoneFacade,
  PhoneDoctorCommand,
  PhoneProvidersCommand,
};
