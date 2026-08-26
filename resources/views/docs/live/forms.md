---
title: Live Forms
description: Model binding, validation, errors, loading, and submission.
toc: true
tocDepth: 3
---

# Live Forms

Live forms keep trust-sensitive validation on the server while providing immediate field synchronization and loading feedback in the browser.

## Form state

```js
form({ name: '', email: '' })
  .rules({
    name: 'required|string|max:80',
    email: 'required|email|max:160',
  })
  .submit('submit')
```

## RNV bindings

```rnv
<form rn-submit="submit">
  <input rn-model.defer="form.data.name" />
  <input type="email" rn-model.defer="form.data.email" />
  <button type="submit" rn-loading.attr="disabled">Save</button>
</form>
```

The browser may synchronize only paths declared by `syncAllow`.
