# Performance

The styling hot path uses interned immutable builders, bounded dynamic-style caches, precompiled SGR sequences per color level, selective reset codes, cached grapheme segmentation, and allocation-light color conversion.

Benchmark both cached style application and property-chain resolution. For terminal workloads, measure bytes written, drain time, coalesced frames, dropped frames, event-loop delay, and long-running heap stability—not just operations per second.

Run `npm run benchmark` and store the resulting JSON as a release artifact. Run `node --cpu-prof`, `node --heap-prof`, and `node --trace-gc` for regression investigations.
