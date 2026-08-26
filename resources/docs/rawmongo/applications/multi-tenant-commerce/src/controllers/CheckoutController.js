export class CheckoutController {
  constructor(service) { this.service = service; }
  async store(req, res) {
    const result = await this.service.placeOrder({
      ...(req?.body || {}),
      tenantId: req?.tenant?.id || req?.context?.tenantId || req?.body?.tenantId,
      correlationId: req?.context?.correlationId || req?.headers?.['x-correlation-id'],
    });
    const payload = { replayed: result.replayed, order: result.order.toObject() };
    return res?.status ? res.status(result.replayed ? 200 : 201).json(payload) : payload;
  }
}

export default CheckoutController;
