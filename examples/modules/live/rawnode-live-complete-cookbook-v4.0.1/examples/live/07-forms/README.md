# Server Forms and Browser Form State

**Source-verified** · **Test-verified** · **Executed in this response** · **Browser integration**

**Coverage:** Examples 16–17

## Purpose

Shows the current server LiveForm and browser LiveFormController contracts.

## Level

Advanced

## Runtime

Node server; browser; test

## Prerequisites

The package root with native ESM enabled; Node.js 22 or newer for the executable tests; no external npm packages. Browser scenarios additionally require the published Live and RawSocketClient asset graphs and the active Live layout.

## Directory Structure

```text
07-forms/
├── app/Http/Live/ContactForm.js
├── browser/contact-form.js
├── resources/views/live/contact-form.rnv
├── tests/forms.test.js
```

## Complete Files

**File**: `examples/live/07-forms/app/Http/Live/ContactForm.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import { LiveComponent, action, form } from '#live';
export default class ContactForm extends LiveComponent {
  static key = 'contact-form';
  static explicitActions = true;
  static actions = { submit: action().validate((params) => params.length === 0) };
  static syncAllow = ['contact.*'];
  async mount(props = {}) {
    await super.mount({
      contact: form({ name: String(props.name || ''), email: String(props.email || ''), message: '' })
        .rules({ name: 'required|string|min:2|max:80', email: 'required|email|max:160', message: 'required|string|min:10|max:2000' })
        .submit('submit'),
      sent: false,
    });
  }
  submit() {
    const contact = this.state.contact;
    if (!contact.validate()) { for (const [field, message] of Object.entries(contact.errors)) this.error(field, message); return false; }
    this.clearErrors(); this.state.sent = true; return true;
  }
  async renderInner() { return `<form><input name="name" value="${escape(this.state.contact.get('name'))}"><button>Send</button></form>`; }
}
function escape(value) { return String(value).replace(/[&<>"]/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c])); }
```
**File**: `examples/live/07-forms/browser/contact-form.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
export function mountContactForm(RawNode, component) {
  const form = RawNode.forms().register('contact', {
    componentId: component.getAttribute('data-rn-cid'),
    root: component.querySelector('[data-rn-live-form="contact"]'),
    initial: { name: '', email: '', message: '' },
    allowed: ['name','email','message'],
    action: 'submit',
    syncAction: null,
  });
  return () => RawNode.forms().remove(form.id);
}
```
**File**: `examples/live/07-forms/resources/views/live/contact-form.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<form data-rn-live-form="contact" rn-submit.prevent="submit">
  <label>Name <input name="name" rn-model="contact.name" value="{{ contact.data.name }}" /></label>
  <p data-rn-form-error="name">{{ errors.name || '' }}</p>
  <label>Email <input name="email" rn-model.lazy="contact.email" value="{{ contact.data.email }}" /></label>
  <p data-rn-form-error="email">{{ errors.email || '' }}</p>
  <label>Message <textarea name="message" rn-model.defer="contact.message">{{ contact.data.message }}</textarea></label>
  <p data-rn-form-error="message">{{ errors.message || '' }}</p>
  <button type="submit" rn-loading.attr="aria-busy">Send</button>
</form>
```
**File**: `examples/live/07-forms/tests/forms.test.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { form } from '#live';
import { LiveFormController } from '#rawnode-live/browser';

test('server LiveForm tracks values, errors, touched and dirty state', () => {
  const contact = form({ email: '' }).rules({ email: 'required|email' }).submit('submit');
  contact.set('email', 'bad');
  assert.equal(contact.validate(), false);
  assert.equal(contact.errors.email, 'email must be a valid email.');
  assert.equal(contact.toJSON().dirty.email, true);
  contact.reset();
  assert.deepEqual(contact.toJSON().errors, {});
});

test('browser form controller sets, resets and disposes forms through its snapshot API', () => {
  const controller = new LiveFormController({ engine: { call: async () => ({ ok: true }) } });
  const api = controller.register('profile', { componentId: 'c1', values: { name: 'Ada' }, allowed: ['name'] });
  api.set('name', 'Grace');
  assert.equal(api.snapshot().values.name, 'Grace');
  assert.equal(api.snapshot().dirty.includes('name'), true);
  api.reset();
  assert.equal(api.snapshot().values.name, 'Ada');
  assert.equal(api.cancel(), false);
  controller.close();
  assert.deepEqual(controller.snapshot(), []);
});
```


## Run Commands

From the cookbook root:

```bash
node --test examples/live/07-forms/tests/forms.test.js
```

For source and package-wide verification:

```bash
node tools/verify.mjs
```

## Expected Result

Server validation produces field errors and dirty/touched state. Browser snapshots expose values, errors, dirty, touched, and pending fields.

## Execution Flow

```text
browser directive or public API
    → Live operation identity
    → Live browser control plane
    → LiveClientTransport
    → canonical RawSocketClient
    → LiveProtocolRouter
    → snapshot and scope verification
    → operation ledger and scheduler
    → action middleware and validation
    → component mutation and render
    → acknowledgement and live_response
    → ownership-aware browser reconciliation
    → cleanup and diagnostics
```

## Failure Behavior

Server LiveForm uses a shallow copy for initial nested objects; nested dirty tracking is documented as a current limitation. Browser cancellation returns false when no submit is active.

## Cleanup

The executable examples close every runtime, scheduler, store, browser coordinator, listener, timer, observer, upload task, or cluster subscription they create. Browser examples use component scope or navigation lifecycle disposal where available. Finite Console examples do not start transports.

## Production Notes

Use explicit actions, a non-empty Live secret, server-derived identity and tenant scope, bounded payloads, production room defaults, protected internal routes, deterministic asset publication, and the canonical `node raw serve` lifecycle. Enable Redis and clustering only after health, failure, and shutdown behavior have been validated in the target environment.

## Verification

This example is source-verified against the copied canonical RawNode Live v4.0.1 server/browser graph. Any package test listed above was executed during package construction. A browser integration label does not claim browser execution; scenarios marked **Real-browser validation required** must follow `docs/BROWSER-VALIDATION.md`.

## Validation Status

- Source API checked: yes
- JavaScript syntax checked: yes
- Node test included: yes
- Executed in package validation: yes
- Real-browser execution: not claimed
- External infrastructure execution: not claimed unless explicitly stated
