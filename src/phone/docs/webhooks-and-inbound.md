# Webhooks, Receipts, and Inbound Messages

Always capture the raw request body before JSON or form decoding. Signature verification depends on the exact bytes and, for some providers, the exact public URL and sorted parameters.

Receipt processing performs:

1. Body-size enforcement.
2. Provider signature verification.
3. Timestamp and replay-window enforcement.
4. Provider-specific parsing.
5. Receipt deduplication.
6. Monotonic state transition.
7. Persistence, metrics, and events.

Inbound processing follows the same trust boundary, then normalizes the sender, recipient, text, media, provider message ID, and metadata. Keyword routes are prioritized and may match exact text, prefixes, or regular expressions.
