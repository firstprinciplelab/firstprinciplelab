# Security Policy

## Supported line

The enterprise upgrade targets Node.js 20 or newer. Security fixes should be applied to the newest release; compatibility behavior remains available through the `compat`/`v1` profile.

## Reporting

Report suspected vulnerabilities privately to the RawNode maintainers. Include the affected version, minimal reproduction, impact, deployment assumptions, and whether the issue crosses a configured trust boundary. Do not include production credentials or personal data.

## Deployment requirements

- Terminate TLS with a maintained configuration and redirect plaintext traffic where appropriate.
- Configure trusted proxies explicitly. Never enable trust for every address behind an untrusted network path.
- Restrict Host values and management endpoints.
- Set request-target, header, body, decompressed-body, multipart, connection, and concurrency limits for the deployment.
- Use safe/strict/enterprise profiles for untrusted traffic.
- Use secure session cookies, CSRF protection, authentication, authorization, and output escaping from the corresponding RawNode modules.
- Keep error details and stack traces disabled in production responses.
- Treat request IDs and forwarding headers as untrusted unless rewritten by a trusted edge.
- Place upload and static roots outside sensitive source/configuration directories.
- Keep symlink following disabled unless the realpath policy is understood.
- Do not expose diagnostics or metrics publicly without network and application authorization.

## Built-in boundaries

The HTTP module provides parser error handling, bounded bodies and decompression, streaming multipart cleanup, path containment, conditional/range validation, quality-aware encoding negotiation, security headers, CORS policy, Host policy, trusted-proxy compilation, request limits, rate limiting, structured errors, redacted diagnostics, and bounded metrics labels.

These controls do not replace application authorization, secret management, database policy, business validation, or infrastructure patching.
