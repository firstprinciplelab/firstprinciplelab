'use strict';
import Inventory from './InventoryService.js';
import Orders from './OrdersService.js';
import PlaceOrderWorkflow from './Workflows/PlaceOrderWorkflow.js';
export default async function registerMicroservices(fabric) {
  fabric.registerService(Inventory.definition, Inventory.handlers);
  fabric.registerService(Orders.definition, Orders.handlers);
  fabric.registerSaga(PlaceOrderWorkflow);
}
