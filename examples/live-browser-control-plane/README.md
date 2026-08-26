# RawNode Live v4 Browser Control Plane Example

This example demonstrates the v4 ownership model, local Reactive state, safe browser commands, action batching, latest-only scheduling, streaming collections, Live forms, permanent client-owned DOM, diagnostics, and server-authoritative persistence.

Copy the files into their corresponding application paths, register the route file from `routes/web.js`, publish assets when your deployment serves from `public/assets`, and start the canonical server:

```bash
node raw live:publish-assets --clean
node raw serve
```

Open `/examples/live-browser-control-plane` and inspect `RawNode.browserStats()` in the browser console.
