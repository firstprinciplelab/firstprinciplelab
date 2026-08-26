'use strict';

import { syntheticId } from './helpers.js';

export function createIotDomain(faker) {
  const api = {
    device(options = {}) {
      return {
        id: options.id || syntheticId('device_test', faker.uuid()),
        serial: options.serial || `RN-${faker.random.string(12, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`,
        type: options.type || faker.random.choice(['thermostat', 'meter', 'tracker', 'gateway', 'sensor']),
        firmware: options.firmware || `${faker.random.int(1, 5)}.${faker.random.int(0, 20)}.${faker.random.int(0, 100)}`,
        online: options.online ?? faker.random.boolean(0.9),
        installedAt: options.installedAt || faker.date.past({ years: 4 }),
        location: options.location || faker.address.location(),
        synthetic: true,
      };
    },
    telemetry(options = {}) {
      const device = options.device || api.device();
      const temperature = options.temperature ?? faker.random.float(-20, 60, 2);
      return {
        id: options.id || syntheticId('telemetry_test', faker.uuid()),
        deviceId: device.id,
        recordedAt: options.recordedAt || faker.now(),
        readings: options.readings || {
          temperature,
          humidity: faker.random.float(0, 100, 2),
          battery: faker.random.float(0, 100, 1),
          signal: faker.random.int(-120, -20),
        },
        synthetic: true,
      };
    },
  };
  return Object.freeze(api);
}

export default createIotDomain;
