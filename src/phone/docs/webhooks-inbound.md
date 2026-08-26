# Webhooks, Delivery Receipts, and Inbound Messages

## Preserve the raw request body

Signature verification must use the exact bytes received. Configure the HTTP route so `rawBody` remains available before JSON or form parsing changes the payload.

## Receipt endpoint

```js
export async function receipt(req, res) {
  const result = await phone.processWebhook('telnyx', req);
  return res.status(202).json({ accepted: true, duplicate: result.duplicate });
}
```

The processor:

1. Verifies the provider signature.
2. Enforces the replay window.
3. Normalizes the provider receipt.
4. Deduplicates the event.
5. Resolves the internal message.
6. Applies a monotonic state transition.
7. Persists status and history.
8. Emits metrics and events.

A later duplicate or lower-ranked state cannot regress a delivered message.

## Inbound endpoint

```js
export async function inbound(req, res) {
  const result = await phone.processInboundWebhook('twilio', req);
  return res.status(202).json({ accepted: true, duplicate: result.duplicate });
}
```

## Keyword routing

```js
const router = phone.manager.inbound.router;

router.on('STOP', async (message) => {
  await phone.suppress(message.from, { reason: 'recipient-opt-out' });
});

router.on('HELP', async (message) => {
  await phone.to(message.from).text('Support: support@example.test').send();
});
```

Inbound processing deduplicates provider events before dispatching a keyword handler.

## Supported verification styles

- Twilio exact URL plus sorted form parameters.
- Twilio JSON body hash.
- Telnyx Ed25519 signatures and timestamp window.
- Bandwidth HMAC over the raw payload.
- Generic constant-time HMAC for providers configured with a webhook secret.
- Custom `webhookVerifier` functions.
