'use strict';
import { defineService } from '#microservice/contracts';
export const definition = defineService('inventory', {
  version: '1.0.0',
  description: 'Inventory reservation service.',
  operations: {
    reserve: { kind: 'command', idempotent: true, idempotency: { required: true }, transports: ['local', 'tcp', 'http'], authorization: { permission: 'inventory.reserve' } },
    release: { kind: 'command', idempotent: true, idempotency: { required: true }, transports: ['local', 'tcp', 'http'], authorization: { permission: 'inventory.release' } },
    availability: { kind: 'query', transports: ['local', 'tcp', 'http', 'ws'] },
  },
});
export class InventoryService {
  constructor() { this.reservations = new Map(); }
  async reserve(input) { const id = String(input.reservationId); if (this.reservations.has(id)) return this.reservations.get(id); const value = { reservationId: id, sku: input.sku, quantity: input.quantity, state: 'reserved', at: Date.now() }; this.reservations.set(id, value); return value; }
  async release(input) { const value = this.reservations.get(String(input.reservationId)); if (!value) return { released: false }; this.reservations.delete(String(input.reservationId)); return { released: true, reservationId: input.reservationId }; }
  async availability(input) { return { sku: input.sku, available: 1_000, checkedAt: Date.now() }; }
}
export default { definition, handlers: new InventoryService() };
