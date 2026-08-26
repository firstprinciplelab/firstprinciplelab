# Real-Browser Validation Procedure

The package’s Node tests validate contracts and deterministic DOM behavior. They do not certify native browser integrations.

## Browsers

Execute the suite in current supported desktop and mobile versions of Chromium, Firefox, Safari, Mobile Safari, and Chrome for Android.

## Required scenarios

1. Initial full-page SSR remains usable before JavaScript.
2. Exactly one physical WebSocket appears for one auth/namespace identity.
3. Reconnect, ACK, heartbeat, and queue activity are owned by RawSocketClient.
4. Counter action success, rejection, timeout, and reconnect release loading-owned disabled state.
5. Focus, text selection, checkbox/radio state, dirty inputs, scroll, `<details>`, and IME composition survive patches where policy requires preservation.
6. Nested Live components, Reactive-owned regions, client-owned regions, and permanent keyed nodes preserve ownership.
7. Poll timers and IntersectionObservers do not duplicate after repeated patches.
8. SDSPA owns history, head state, styles, scripts, page mount/unmount, scroll, and fallback reload.
9. Live components are rediscovered once after an SDSPA commit.
10. Multi-tab leader expiry and claim failover work under background-tab timer throttling.
11. Offline journal persistence survives reload and reconciles status before replay.
12. Upload progress, cancellation, chunking, retry, finalization, and cleanup work against authenticated endpoints.
13. Keyboard-only navigation, focus visibility, live regions, error announcements, and screen-reader labels are verified.
14. A multi-hour navigation/action soak shows no increasing listeners, timers, observers, ACK callbacks, component scopes, or detached DOM nodes.

## Evidence to capture

- browser/version and operating system;
- server build and manifest SHA-256;
- Network WebSocket count and packet trace;
- heap snapshots before/after soak;
- `RawNode.stats()` and `RawNode.browserStats()` snapshots;
- accessibility audit and manual keyboard results;
- screenshots or recordings only where useful;
- failures with exact packet, operation ID, component ID, revision, and browser lifecycle state.

## Status

This cookbook does not claim that these browser procedures were executed. They remain explicit release-certification gates.
