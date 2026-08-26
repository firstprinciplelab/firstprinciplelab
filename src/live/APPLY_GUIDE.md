# Anchor/Payload Apply Guide

Use the generated patch (`rawnode-live-nextlevel.patch`) for exact application. The most important anchor-based replacements are below.

**File**: src/security/checksum.js  
**Anchor**: Locate this exact block:
```js
export function signChecksum({ secret, componentName, data }) {
  const h = createHmac('sha256', String(secret || ''));
  h.update(String(componentName || ''));
  h.update('|');
  h.update(stableStringify(data ?? null));
  return h.digest('base64url');
}
```
**Action**: Replace the entire file with the upgraded `src/security/checksum.js` in this package.  
**Payload**:
```js
// See src/security/checksum.js in rawnode-live-nextlevel.
```

**File**: src/server/LiveRuntime.js  
**Anchor**: Locate this exact block:
```js
async handleLiveAction(connection, payload, broadcaster) {
```
**Action**: Replace the entire file with the upgraded `src/server/LiveRuntime.js` in this package.  
**Payload**:
```js
// See src/server/LiveRuntime.js in rawnode-live-nextlevel.
```

**File**: resources/assets/js/live.js  
**Anchor**: Locate this exact block:
```js
window.RawNode.live = {
    host: window.location.hostname,
    port: window.location.port ? Number(window.location.port) : 3000,
};
```
**Action**: Replace the client file with the upgraded `resources/assets/js/live.js` in this package.  
**Payload**:
```js
// See resources/assets/js/live.js in rawnode-live-nextlevel.
```
