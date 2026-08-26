# RawNode Live vNext Counter

Copy the three example files to their matching application paths, ensure the HTTP route module is loaded, then run the canonical server command:

```bash
node raw serve
```

Open `/examples/live-vnext-counter`. The example intentionally uses the existing `LiveComponent`, `action()`, `.rnv` view, persistence, broadcast, full-page, and SDSPA contracts. Protocol v3 and the canonical RawSocketClient transport are negotiated by the upgraded runtime without changing the component declaration.
