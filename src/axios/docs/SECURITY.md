# Security model

RawNode Axios treats outbound HTTP as a security boundary.

The central policy validates protocol, hostname, port, URL size, query count, DNS answers, IP address classes, and redirect destinations. When DNS validation succeeds, the validated addresses are pinned into the Node lookup callback used by the transport, reducing time-of-check/time-of-use exposure.

Production profiles block loopback, private, link-local, multicast, unspecified, and reserved ranges unless explicitly allowed. URL credentials are rejected. Sensitive headers are removed on cross-origin redirects, and HTTPS-to-HTTP downgrades are rejected by default.

Bodies, decoded bodies, headers, decompression expansion, queue bytes, worker bytes, and diagnostic history are bounded. Authentication headers, cookies, API keys, secrets, signed query fields, and credentials are centrally redacted before events or diagnostics are emitted.
