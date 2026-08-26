# Compatibility

## Runtime

| Area | Support |
|---|---|
| Node.js | 20 and newer |
| Module system | ESM |
| Runtime dependencies | None |
| Plain TCP | Supported |
| TLS and mTLS | Supported |
| HTTP plus TCP on one port | Supported |
| HTTPS plus TLS TCP on one port | Supported |
| Externally accepted Duplex streams | Supported |

## Public API

The original root exports remain stable:

- `RawNodeServer`
- `SecureRawNodeServer`
- `SocketSkin`
- `ExpressSkin`
- `startCluster`

The original `TcpClient(host, port, options)` constructor and eager `socket`, `writer`, and `parser` fields remain available.

## Wire compatibility

| Peer combination | Result |
|---|---|
| Legacy client ↔ legacy server | Unchanged |
| Legacy client ↔ enterprise server | V1/V2 compatibility |
| Enterprise client ↔ legacy server | V1/V2; negotiated features remain disabled |
| Enterprise client ↔ enterprise server | V1/V2 or negotiated V3 features |
| Legacy compression peer | Compatibility mode |
| Typed compression peer | Explicit compressed frame type |

V3 is additive and capability-negotiated. It is not emitted to an unnegotiated peer.

## Event envelopes

Both forms remain supported:

```js
{ e: 'event:name', d: payload, i: ackId }
```

```js
['event:name', payload]
```

ACK responses continue to use the existing correlation fields. New Promise APIs wrap the same protocol.

## Profiles

`compat` favors historical defaults while retaining correctness fixes. `enterprise` enables finite production ceilings and observability. Selecting a profile does not change application event names or route behavior.

## Semver commitments

- Public root exports will not be removed in the 2.x line.
- V1/V2 parsers remain available in the 2.x line.
- Enterprise features that affect the wire are negotiated.
- New production limits may be added only with documented defaults.
- Security corrections may tighten invalid input handling without preserving unsafe behavior.
