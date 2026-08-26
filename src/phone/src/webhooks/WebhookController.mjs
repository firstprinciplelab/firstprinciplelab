'use strict';
export class WebhookController {
  constructor(router) { this.router = router; }
  async handle(req, res) { try { const provider = req.params?.provider || req.query?.provider; const result = await this.router.handle(provider, req.webhook || req); return res?.status?.(200)?.json?.({ ok: true, result }) ?? result; } catch (error) { return res?.status?.(error.status || 400)?.json?.({ ok: false, error: error.code || 'PHONE_WEBHOOK_ERROR' }) ?? Promise.reject(error); } }
}
export default WebhookController;
