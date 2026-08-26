---
title: Live Deployment
description: Security, Redis, clustering, metrics, and graceful shutdown.
toc: true
tocDepth: 3
---

# Live Deployment

Production deployment must fail closed on secrets, action exposure, trust profiles, and unknown source changes.

## Essential policy

```env
NODE_ENV=production
LIVE_SECRET=replace-with-a-long-random-secret
LIVE_EXPLICIT_ACTIONS=true
LIVE_ROOMS_DEFAULT_ALLOW=false
LIVE_VIEW_FREEZE=true
LIVE_MARKDOWN_LIVE_COMPONENT_ALLOW=docs-*
```

## Horizontal scale

Use Redis-backed Live state, room broadcasts, and cluster transport when multiple application processes serve the same users. Validate fencing, ordering, replay, and degraded-state behavior in the deployment environment.

## Observe

Monitor action latency, pending operations, scheduler pressure, patch duration, reconnects, active trees, and event-loop delay.
