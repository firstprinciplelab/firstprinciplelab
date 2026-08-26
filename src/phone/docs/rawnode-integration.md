# RawNode Framework Integration

The following changes are additive. Keep existing aliases and providers intact.

**File**: `package.json`

**Anchor**: Locate this exact block:

```json
"#events/*": "./src/events/*",
```

**Action**: Insert after it:

**Payload**:

```json
"#phone": "./src/phone/index.mjs",
"#phone/*": "./src/phone/*",
```

---

**File**: `src/foundation/providers/index.js`

**Anchor**: Locate this exact block:

```js
export { EventServiceProvider } from './EventServiceProvider.js';
```

**Action**: Insert after it:

**Payload**:

```js
export { PhoneServiceProvider } from '#phone/integrations';
```

---

**File**: `config/app.js`

**Anchor**: Locate this exact block:

```js
providers: [
```

**Action**: Insert after it:

**Payload**:

```js
PhoneServiceProvider,
```

---

**File**: `config/phone.js`

**Anchor**: Locate this exact block:

```js
export default {
```

**Action**: Replace it with:

**Payload**:

```js
import phoneConfig from 'phone/config';

export default {
  ...phoneConfig,
  profile: process.env.PHONE_PROFILE || (process.env.NODE_ENV === 'production' ? 'production' : 'v1'),
};
```

The service provider binds `phone.manager`, `phone`, `phone.queue`, `phone.receipts`, `phone.inbound`, `phone.outbox`, `phone.verification`, `phone.metrics`, and `phone.health`; registers phone console commands; and adds `app.phone()` when possible.
