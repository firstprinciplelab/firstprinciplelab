# Architecture

RawNode Axios separates reusable client state from individual request and stream state.

```text
Public API
├── LegacyAxios compatibility façade
├── HttpFacade
├── RequestBuilder
└── AxiosManager / named clients
       │
       ▼
HttpClient canonical lifecycle
├── AxiosConfiguration
├── OutboundSecurityPolicy
├── InterceptorManager
├── MemoryHttpCache / RawNodeCacheAdapter
├── RequestScheduler
├── RetryPolicy / RetryBudget
├── CircuitBreakerRegistry
├── TransportRegistry
│   ├── Http1Transport
│   └── Http2Transport
├── BodyEncoder / BodyDecoder / MultipartBuilder
├── JsonWorkerPool
└── Metrics / health / diagnostics / flight recorder
```

Every public verb converges on `HttpClient.request()`. The engine creates one normalized request object and one total deadline, then performs security validation, cache lookup, admission control, transport, redirects, retries, decoding, response interception, and observation.

`LegacyAxios` remains a `Transform` for compatibility, but modern HTTP operations are composition-based and do not inherit stream lifecycle state.
