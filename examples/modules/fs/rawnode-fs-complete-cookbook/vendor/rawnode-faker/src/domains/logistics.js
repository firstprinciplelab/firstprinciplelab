'use strict';

import { alphaPattern, syntheticId } from './helpers.js';

export function createLogisticsDomain(faker) {
  const api = {
    trackingNumber(options = {}) {
      const carrier = String(options.carrier || faker.random.choice(['RNX', 'RNP', 'RNL'])).toUpperCase();
      return `${carrier}${alphaPattern(faker, options.pattern || '############')}`;
    },
    warehouse(options = {}) {
      const location = options.location || faker.address.location();
      return {
        id: options.id || syntheticId('wh_test', faker.uuid()),
        code: options.code || `WH-${faker.random.string(5, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')}`,
        name: options.name || `${location.city} Fulfillment Center`,
        location,
        capacity: options.capacity ?? faker.random.int(1_000, 100_001),
        synthetic: true,
      };
    },
    shipment(options = {}) {
      const shippedAt = options.shippedAt || faker.date.recent(30);
      const eta = options.eta || new Date(shippedAt.getTime() + faker.random.int(1, 10) * 86_400_000);
      return {
        id: options.id || syntheticId('ship_test', faker.uuid()),
        trackingNumber: options.trackingNumber || api.trackingNumber(options),
        carrier: options.carrier || 'RawNode Express',
        origin: options.origin || api.warehouse(),
        destination: options.destination || faker.address.location(),
        status: options.status || faker.random.choice(['label_created', 'in_transit', 'out_for_delivery', 'delivered']),
        weightKg: options.weightKg ?? faker.random.float(0.1, 50, 2),
        shippedAt,
        estimatedDeliveryAt: eta,
        synthetic: true,
      };
    },
  };
  return Object.freeze(api);
}

export default createLogisticsDomain;
