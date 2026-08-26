# Transport Validation

The protocol envelope carries protocol version, operation ID, request ID, schema ID, schema build ID, revision, mode, transport, locale, tenant/team context, deadline, field mask, capabilities, data, and bounded metadata.

Supported bridges:

- HTTP request/response
- WebSocket request events
- RawNode Live calls/actions
- SDSPA validation negotiation
- TCP command/event envelopes
- UDP datagrams

Browsers normally use HTTP, WebSocket, or Live. TCP and UDP integrations validate server-side protocol envelopes because ordinary browser JavaScript cannot open arbitrary TCP or UDP sockets.

Schema build mismatches return a conflict that instructs the client to refresh its manifest.
