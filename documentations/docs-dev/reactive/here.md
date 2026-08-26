You’ve actually got **two separate problems** happening at once:

1. the **morph engine is being called with the wrong argument type**, which causes the `Node.replaceChild` exception and forces your router to fall back to `replaceChildren()`.

2. even when navigation “works”, your **SPA responses intentionally do not include layout/head output**, so any page-specific CSS/scripts that normally come from layout sections will never arrive on SPA navigations (so they only appear after a hard refresh).

Below are concrete fixes for both.

---

## 1) Why you’re getting `Node.replaceChild: Argument 1 does not implement interface Node`

This error matches a very specific bug in your Live DOM adapter:

* `deferMorph(root, toNodeOrHtml, opts)` expects **a DOM Node or an HTML string** as its 2nd argument. You can see that in the signature/docs and how it passes `toNodeOrHtml` into `morph(rootEl, toNodeOrHtml, ...)`.

* But `liveDomAdapter.js` is currently calling `deferMorph()` with a **function** (`() => runMorph(...)`) as the 2nd argument.

That means the morph engine eventually receives a function where it expected a node/string, and it ends up trying to `replaceChild(function, node)` → boom.

### Fix: use `deferDOM`, not `deferMorph`, in `liveDomAdapter.js`

In `src/Core/Reactive/libs/liveDomAdapter.js`, find the block that looks like this (the broken call):

```js
_ret = await deferMorph(
  root,
  () => runMorph(root, to, engineOpts),
  { mode: toDeferMode(schedule), rebootstrap: CFG.rebootstrap !== false }
);
```

Replace it with:

```js
_ret = await deferDOM(
  root,
  () => runMorph(root, to, engineOpts),
  { mode: toDeferMode(schedule), rebootstrap: CFG.rebootstrap !== false }
);
```

And ensure you import `deferDOM`:

```js
import { deferDOM } from "./defer-dom.js";
```

This aligns with the comment in your adapter that says it wants to “Execute morph under deferDOM (pause MO)” (i.e., pause observers + schedule), but let the engine runner do the morph.

Once you do this, the `Node.replaceChild…` error should stop, and the router should stop needing to fall back.

---

## 2) Why assets (CSS/styles/etc.) don’t show up until you refresh

This one is **by design in your current PHP view engine**.

In SPA mode, your engine returns only the **content section** + the JSON state script, and **does not render the layout**. In the backend code you shared, the SPA branch is literally:

```php
if ($isSpa === true) {
    return $this->yieldContent('content', $content) . $script;
}
```



So on SPA navigations you will *not* get anything that normally comes from the layout/head, including things like:

* `@yield('styles')`
* any `wp_enqueue_style()` output that only appears in the full layout head
* per-page style blocks/links
* per-page scripts

You even have a comment acknowledging scripts won’t execute on SPA morphs, so SPA responses are kept clean (no executable JS state).

So: the page HTML changes, but **the head stays whatever it was on the initial load** → missing CSS “magically appears” only after a full refresh.

### Fix strategy (recommended): include “head assets payload” in SPA responses, then inject it client-side

You want SPA responses to include *some representation* of page-specific assets (at least styles). The cleanest approach is:

* On the server: include the `styles` section in the SPA response, but wrap it so it doesn’t execute immediately (e.g., a `<template>`).
* On the client: when you fetch SPA HTML, extract that template and move its `<link>/<style>` into `document.head`.

#### Server change (Engine.php)

In the `$isSpa === true` branch, change it from returning only `content` to also returning a template for head styles:

```php
if ($isSpa === true) {
    $styles = $this->yieldContent('styles', '');
    $head = '';

    if (!empty(trim($styles))) {
        $head .= "<template id=\"__RAWPRESS_SPA_HEAD__\">{$styles}</template>";
    }

    return $head . $this->yieldContent('content', $content) . $script;
}
```

This keeps SPA responses “markup-only” (no executing scripts), but still ships the style/link tags you need.

> If your section name isn’t `'styles'`, swap it to whatever you’re using in your layouts.

#### Client change (createRouter.js)

In `_applyServerSpa`, after you do:

```js
tpl.innerHTML = html;
```

…extract the template and inject it into the real head:

```js
function _applySpaHeadFromTemplate(tpl) {
  const t = tpl.content.querySelector("#__RAWPRESS_SPA_HEAD__");
  if (!t) return;

  // Optional: clear previously injected SPA head assets
  document.head.querySelectorAll("[data-rawpress-spa-head]").forEach((n) => n.remove());

  // Move link/style nodes into <head>
  const nodes = Array.from(t.content.querySelectorAll("link, style"));
  for (const n of nodes) {
    n.setAttribute("data-rawpress-spa-head", "1");
    document.head.appendChild(n);
  }

  // Remove the template from the fragment so it doesn't end up in the outlet
  t.remove();
}
```

And call it in `_applyServerSpa` right after parsing `tpl` and before you move content into `wrap`:

```js
_applySpaHeadFromTemplate(tpl);
```

This will make per-page CSS arrive and apply on SPA navigation without requiring refresh.

---

## 3) Why `typeof window.rawnodelivedom` shows `undefined`

A couple important points here:

* Your `libs/dom.js` **does attach** `rawnodelivedom` to `window` when it runs: `window.rawnodelivedom = rawnodelivedom;`

* But in your router, you’re loading that engine **lazily** (only when `_getServerSpaAdapter()` runs). So on the initial page load, it’s normal for it to be undefined until the first serverSpa navigation triggers the import.

Also: parts of your stack use `rawnodeDeferDom`’s selection logic, which will use either `window.rawnodelivedom` *or* `window.rawnodelivedomLIS`.
So depending on which engine is present, checking only `window.rawnodelivedom` can be misleading.

If you want `window.rawnodelivedom` present immediately (for debugging), you can proactively prime it in `start()` when serverSpa is enabled:

```js
function start() {
  apply(location.href, "start", history.state || {});

  if (serverSpaEnabled) {
    _getServerSpaAdapter(); // fire-and-forget to load dom.js + adapter early
  }

  if (serverSpaEnabled && serverSpaCaptureLinks && !_offServerSpaDrive) {
    const off = _installServerSpaDrive();
    _offServerSpaDrive = typeof off === "function" ? off : null;
  }
}
```

---

## What I’d do first (minimum changes to confirm)

1. Patch **`liveDomAdapter.js`** to use `deferDOM` instead of `deferMorph`.
   That should eliminate the `Node.replaceChild…` spam immediately.

2. Patch **Engine.php SPA branch** to include a head/styles payload, because right now SPA mode returns only content+state.

If you apply those two, you should see:

* morph stops failing
* the router stops falling back
* page-specific CSS appears without refresh

If after that you still have “assets” missing, it’ll almost certainly be **page-specific JS** (which won’t execute if it arrives as markup), and we can wire a “module imports list” into `__RAWNODE_STATE__` and `import()` them after morph.
