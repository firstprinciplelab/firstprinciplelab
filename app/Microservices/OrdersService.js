'use strict';
import { defineService } from '#microservice/contracts';
export const definition = defineService('orders', {
  version: '1.0.0',
  description: 'Order command/query service demonstrating progressive distribution.',
  dependencies: [{ service: 'inventory', version: '1.0.0' }],
  operations: {
    create: { kind: 'command', idempotent: true, idempotency: { required: true }, transports: ['local', 'tcp', 'http'], authorization: { permission: 'orders.create', tenantRequired: true } },
    find: { kind: 'query', transports: ['local', 'tcp', 'http', 'ws'] },
    created: { kind: 'event', delivery: 'at-least-once', transports: ['events', 'ws'] },
  },
});
export class OrdersService {
  constructor() { this.orders = new Map(); }
  async create(input, context) { const id = String(input.id); if (this.orders.has(id)) return this.orders.get(id); const inventory = context.container?.tryResolve?.('microservice')?.client?.('inventory'); const reservation = inventory ? await inventory.reserve({ reservationId: `order:${id}`, sku: input.sku, quantity: input.quantity }, { idempotencyKey: `inventory:${id}`, tenantId: context.envelope.tenantId }) : null; const order = { id, sku: input.sku, quantity: input.quantity, state: 'created', reservation, tenantId: context.envelope.tenantId, createdAt: Date.now() }; this.orders.set(id, order); return order; }
  async find(input) { return this.orders.get(String(input.id)) || null; }
  async created(payload) { return { accepted: true, orderId: payload.id }; }
}
export default { definition, handlers: new OrdersService() };
