'use strict';

import { hashError } from '../../errors/HashError.js';
import { ScryptDriver } from './ScryptDriver.js';
import { Pbkdf2Driver } from './Pbkdf2Driver.js';
import { Argon2idDriver } from './Argon2idDriver.js';

export class DriverRegistry {
  constructor(options = {}) {
    this.drivers = new Map();
    this.register(new ScryptDriver());
    this.register(new Pbkdf2Driver());
    this.register(new Argon2idDriver());
    for (const driver of options.drivers || []) this.register(driver, { replace: true });
  }

  register(driver, options = {}) {
    if (!driver || typeof driver.name !== 'string' || typeof driver.derive !== 'function') throw hashError('HashConfigurationError', 'Password driver must expose name and derive()');
    if (this.drivers.has(driver.name) && options.replace !== true) throw hashError('HashConfigurationError', `Password driver already exists: ${driver.name}`);
    this.drivers.set(driver.name, driver);
    return this;
  }

  get(name) {
    const driver = this.drivers.get(String(name));
    if (!driver) throw hashError('UnsupportedAlgorithmError', `Unsupported password algorithm: ${name}`);
    return driver;
  }

  names() { return Array.from(this.drivers.keys()); }
}

export default DriverRegistry;
