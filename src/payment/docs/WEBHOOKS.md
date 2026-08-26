# Webhook Deployment

1. Mount the payment webhook route before JSON body parsing.
2. Configure one or more active provider webhook secrets.
3. Keep timestamp tolerance narrow enough for replay defense while allowing clock skew.
4. Use a durable RawMongo inbox in multi-process deployments.
5. Use Redis Stream jobs when processing must survive restarts.
6. Make application listeners idempotent.
7. Monitor duplicate, stale, signature-failure, failed, and dead webhook metrics.
8. Use `payment webhooks:replay` only after correcting the processing failure.

During secret rotation, verify against both the new and old secret, designate the new primary secret, and remove the old secret after the provider rotation window closes.
