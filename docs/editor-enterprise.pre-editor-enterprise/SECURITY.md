# Editor Enterprise Security Model

- Dynamic content uses DOM text nodes and an element/attribute allowlist.
- `javascript:` and other non-approved URL protocols are rejected.
- `_blank` links receive `noopener noreferrer`.
- Raw HTML is disabled by default.
- HTTP and WebSocket actions call the same injected authorization policy.
- Comments and workflow transitions have action-specific checks.
- Document size, block count, and nesting depth are bounded.
- ACK queues are bounded and timed out.
- Native WebSocket compatibility is explicit and isolated.
- Production persistence is never silently replaced by an in-memory store.

Applications must still configure CSRF/session/origin controls in their existing RawNode HTTP, Auth, Session, and WebSocket providers.
