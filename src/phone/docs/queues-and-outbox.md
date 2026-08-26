# Queues and Transactional Outbox

The memory queue is intended for development and tests. Redis Streams and RawMongo queue stores support multiple workers, leases, retries, and dead-letter behavior.

A worker claims only available jobs, periodically extends leases where supported, acknowledges successful dispatch, and returns failures with a future availability time. Shutdown stops new claims before releasing or completing in-flight work.

The transactional outbox solves the database-write/message-send gap. Write the business record and phone outbox record in one transaction. A separate processor reserves outbox records and enqueues them. Unique outbox IDs and idempotency keys prevent duplicate publication.
