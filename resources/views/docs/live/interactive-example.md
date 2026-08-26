---
title: Interactive RawNode Live Documentation
description: Nested server-authoritative components inside the RawNode documentation SDSPA.
toc: true
tocDepth: 3
---

# Interactive RawNode Live Documentation

This chapter is an ordinary RawNode View Markdown document served through the RawNode documentation controller and navigated by RawNode SDSPA. It remains readable and navigable without a Live WebSocket. The widgets below are isolated RawNode Live demonstrations; when Live connects, they use the single canonical RawSocketClient connection without taking ownership of the page or documentation router.

## Documentation page ownership

This page is owned by RawNode View and RawNode SDSPA:

```text
HTTP request
    → documentation controller
    → RawNode View Markdown rendering
    → SDSPA document navigation and lifecycle
```

The demonstrations below are separate Live roots. A failed or disconnected Live transport may disable a demonstration, but it must not remove this chapter, its navigation, or its static explanations.

## Nested counter

The child has a stable key and keeps its own local state while the Markdown parent rerenders.

::live name=docs-interactive-counter key=docs:interactive:counter props='{"title":"Nested child counter","initial":0,"step":2}' /

## Server-authoritative search

::live name=docs-search key=docs:interactive:search props='{"version":"1.x","maxResults":8}' /

## Delivery semantics

::live name=docs-delivery-state-demo key=docs:interactive:delivery props='{}' /

## Request ownership

::live name=docs-request-inspector key=docs:interactive:request props='{"path":"/docs/1.x/live/interactive-example","method":"GET"}' /

## Safe local playground

This playground parses and formats JSON on the server. It never evaluates JavaScript.

::live name=docs-code-playground key=docs:interactive:playground props='{"example":"{\\"framework\\":\\"RawNode\\",\\"mode\\":\\"SDSPA\\"}"}' /

## Connection diagnostics

::live name=docs-connection-diagnostics key=docs:interactive:connection props='{}' /
