# Security

## Secrets

- Load credentials from RawNode Config/Dotenv or a secret resolver.
- Never put provider keys in examples, logs, metrics, errors, queue metadata, or source control.
- Rotate any value that appeared in earlier demonstration code.
- Support credential rotation at the application configuration layer.

## Recipient and content controls

Production mode validates E.164 recipients, enforces message byte/segment/recipient limits, and rejects unsupported provider capabilities. Media URLs can be restricted to HTTPS and private-address destinations can be blocked.

## Logging and metrics

RawNode Phone masks recipients and removes credentials, authorization headers, verification codes, message bodies, and signatures from ordinary observability output. Do not add raw user metadata as an unbounded metric label.

## Webhooks

- Capture the exact raw body.
- Require HTTPS externally.
- Verify signatures before parsing or dispatching.
- Compare signatures in constant time.
- Enforce timestamp windows.
- Deduplicate event IDs.
- Set body-size limits.

## Queue data

Message bodies in a durable queue are application data. Restrict database/Redis access and enable storage encryption at the infrastructure or repository layer when required by policy.

## Compliance features

The module provides technical primitives for suppression, opt-out handling, quiet hours, destination policies, and tenant quotas. Application owners remain responsible for configuring these controls to match the jurisdictions and message categories in which they operate.
