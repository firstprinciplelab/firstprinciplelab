'use strict';
import { defineSaga } from '#microservice/workflows';
export const PlaceOrderWorkflow = defineSaga('place-order', {
  version: '1.0.0',
  description: 'Reserve inventory and create an order with compensating release.',
  steps: [
    { name: 'reserve-inventory', retries: 2, async execute(input, { client }) { return await client('inventory').reserve({ reservationId: `order:${input.id}`, sku: input.sku, quantity: input.quantity }, { idempotencyKey: `reserve:${input.id}`, tenantId: input.tenantId }); }, async compensate(result, input, { client }) { await client('inventory').release({ reservationId: result.reservationId }, { idempotencyKey: `release:${input.id}`, tenantId: input.tenantId }); } },
    { name: 'create-order', retries: 1, async execute(input, { client }) { return await client('orders').create(input, { idempotencyKey: `order:${input.id}`, tenantId: input.tenantId }); } },
  ],
});
export default PlaceOrderWorkflow;
