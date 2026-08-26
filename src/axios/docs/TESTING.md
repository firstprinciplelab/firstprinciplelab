# Testing

RawNode Axios uses only Node.js and first-party RawNode primitives.

The included suites cover:

- V1 export and method compatibility
- CommonJS and ESM package surfaces
- Immutable configuration profiles
- URL and SSRF security policy
- HTTP/1.1 integration
- JSON, query, form, redirects, and compression
- Retry and deadline behavior
- AbortSignal cancellation
- Response and decompression limits
- Streaming semantics
- Cache freshness, ETag revalidation, stale fallback, and coalescing
- Legacy callback and event behavior
- Fake transport sequences and assertions
- Pool concurrency
- TypeScript consumer declarations

Run all gates with:

```bash
npm run check
npm test
npm run check:types
npm run doctor
```
