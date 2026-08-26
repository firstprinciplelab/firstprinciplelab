# Complete RawNode Live Workshop

This runnable application demonstrates four full-page, SDSPA-capable Live components: a Counter, Todo board, contact form, and realtime dashboard. It uses explicit actions, signed state, field synchronization, browser events, room-scoped persistence, broadcasting, stream keys, and a small hybrid browser region.

Run the package-level verification first:

```bash
node tools/verify.mjs
```

In a RawNode application, copy `app`, `resources`, and `routes` into the application root, merge `.env.example` into the appropriate dotenv layer, then start only the canonical server command:

```bash
node raw serve
```

The package test is:

```bash
node --test applications/live-workshop/tests/workshop.test.js
```
