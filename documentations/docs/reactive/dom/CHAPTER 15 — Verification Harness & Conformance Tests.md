# **RawNode Reactive — `resources/assets/js/reactive/libs/dom.js` Documentation**

## **CHAPTER 15 — Verification Harness & Conformance Tests**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Why You Want a Morph Test Harness**

`rawnodelivedom` is small, fast, and deterministic—but it is also a **low-level DOM mutation engine** with:

* keyed reuse + keyed moves
* skip/island boundaries
* hook veto paths
* state-preservation behaviors (focus/value/scroll)

That combination means “it looks fine” is not enough. A tiny markup change can flip behavior from:

* **reuse** → **replace**
* **move** → **remove+add**
* **morph** → **skip**

This chapter gives you a copy/paste **browser-native conformance harness** you can keep in your repo to validate behavior across:

* browsers (Chromium/Firefox/Safari)
* template changes
* option/hook changes

No external test framework required.

---

# **2. Drop-In Test Page (Copy/Paste Runnable)**

Create a file like `morph.conformance.html` and serve it from the same origin as your module.

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>rawnodelivedom — Conformance</title>
    <style>
      body { font-family: system-ui, sans-serif; padding: 16px; }
      .pass { color: #0a7; }
      .fail { color: #c22; }
      pre { background: #f6f6f6; padding: 8px; overflow: auto; }
      .case { margin: 10px 0; padding: 10px; border: 1px solid #ddd; border-radius: 8px; }
    </style>
  </head>
  <body>
    <h1>rawnodelivedom — Conformance</h1>
    <div id="report"></div>
    <hr />
    <div id="sandbox"></div>

    <script type="module">
      import morph from "/resources/assets/js/reactive/libs/dom.js";

      const report = document.getElementById("report");
      const sandbox = document.getElementById("sandbox");

      function el(tag, attrs = {}, text = "") {
        const n = document.createElement(tag);
        for (const k in attrs) n.setAttribute(k, attrs[k]);
        if (text) n.textContent = text;
        return n;
      }

      function resetSandbox(html) {
        sandbox.innerHTML = "";
        const root = morph.toElement(html);
        sandbox.appendChild(root);
        return root;
      }

      function assert(cond, msg = "Assertion failed") {
        if (!cond) throw new Error(msg);
      }

      function caseBox(name) {
        const box = el("div", { class: "case" });
        const title = el("div", {}, name);
        title.style.fontWeight = "700";
        box.appendChild(title);
        report.appendChild(box);
        return box;
      }

      async function test(name, fn) {
        const box = caseBox(name);
        try {
          await fn(box);
          const ok = el("div", { class: "pass" }, "PASS");
          box.appendChild(ok);
        } catch (e) {
          const bad = el("div", { class: "fail" }, "FAIL");
          const pre = el("pre");
          pre.textContent = String(e && e.stack ? e.stack : e);
          box.appendChild(bad);
          box.appendChild(pre);
        }
      }

      // ─────────────────────────────────────────────────────────────────────────────
      // TESTS
      // ─────────────────────────────────────────────────────────────────────────────

      await test("1) toElement() parses only the first root node", () => {
        const n = morph.toElement("<div id='a'></div><div id='b'></div>");
        assert(n && n.nodeType === 1, "Expected an element");
        assert(n.id === "a", "Expected first root node (#a) only");
      });

      await test("2) childrenOnly=true skips root attribute updates", () => {
        const root = resetSandbox("<div id='outlet' class='a'><span>ok</span></div>");
        morph(root, "<div id='outlet' class='b'><span>ok</span></div>", { childrenOnly: true });
        assert(root.getAttribute("class") === "a", "Root class must remain unchanged when childrenOnly=true");
      });

      await test("3) Keyed reuse preserves node identity (data-key)", () => {
        const root = resetSandbox(`
          <div id="outlet">
            <p data-key="k1">A</p>
          </div>
        `);
        const p1 = root.querySelector("p");
        morph(root, `
          <div id="outlet">
            <p data-key="k1">B</p>
          </div>
        `);
        const p2 = root.querySelector("p");
        assert(p1 === p2, "Expected the keyed node to be reused (same identity)");
        assert(p2.textContent === "B", "Expected content to update");
      });

      await test("4) Keyed move triggers onNodeMoved", () => {
        const root = resetSandbox(`
          <div id="outlet">
            <div data-key="a">A</div>
            <div data-key="b">B</div>
            <div data-key="c">C</div>
          </div>
        `);

        let moved = 0;
        morph(root, `
          <div id="outlet">
            <div data-key="c">C</div>
            <div data-key="b">B</div>
            <div data-key="a">A</div>
          </div>
        `, {
          onNodeMoved() { moved++; }
        });

        const order = Array.from(root.children).map(n => n.getAttribute("data-key")).join("");
        assert(order === "cba", "Expected keyed nodes to be moved into the new order");
        assert(moved > 0, "Expected onNodeMoved to be called at least once");
      });

      await test("5) staticAttr (data-rn-nomorph) skips subtree morphing on target", () => {
        const root = resetSandbox(`
          <div id="outlet">
            <div id="island">LIVE</div>
          </div>
        `);

        morph(root, `
          <div id="outlet">
            <div id="island" data-rn-nomorph>SHOULD_NOT_APPLY</div>
          </div>
        `);

        const island = root.querySelector("#island");
        assert(island.textContent === "LIVE", "Expected island to remain unchanged because target is marked static");
      });

      await test("6) ignore(el) skips subtree morphing when predicate matches target", () => {
        const root = resetSandbox(`
          <div id="outlet">
            <div class="third-party">LIVE</div>
          </div>
        `);

        morph(root, `
          <div id="outlet">
            <div class="third-party">SHOULD_NOT_APPLY</div>
          </div>
        `, {
          ignore(el) { return el.classList && el.classList.contains("third-party"); }
        });

        const tp = root.querySelector(".third-party");
        assert(tp.textContent === "LIVE", "Expected ignore() to prevent subtree morphing");
      });

      await test("7) diffClass=true updates classes as deltas", () => {
        const root = resetSandbox(`<div id="outlet" class="a b"></div>`);
        morph(root, `<div id="outlet" class="b c"></div>`, { diffClass: true });
        assert(root.classList.contains("b"), "Expected class b present");
        assert(root.classList.contains("c"), "Expected class c added");
        assert(!root.classList.contains("a"), "Expected class a removed");
      });

      await test("8) diffStyle=true updates style properties as deltas", () => {
        const root = resetSandbox(`<div id="outlet" style="color: red; margin: 4px;"></div>`);
        morph(root, `<div id="outlet" style="color: blue; padding: 2px;"></div>`, { diffStyle: true });
        assert(root.style.color === "blue", "Expected color updated to blue");
        assert(root.style.padding === "2px", "Expected padding added");
        assert(root.style.margin === "", "Expected margin removed");
      });

      await test("9) onBeforeNodeAdded can replace the node being inserted", () => {
        const root = resetSandbox(`<div id="outlet"></div>`);
        morph(root, `<div id="outlet"><span id="x">X</span></div>`, {
          onBeforeNodeAdded(node) {
            if (node.nodeType === 1 && node.id === "x") {
              const repl = document.createElement("em");
              repl.id = "x";
              repl.textContent = "REPLACED";
              return repl;
            }
          }
        });
        const x = root.querySelector("#x");
        assert(x && x.nodeName.toLowerCase() === "em", "Expected inserted node to be replaced by <em>");
        assert(x.textContent === "REPLACED", "Expected replaced node content");
      });

      await test("10) onBeforeNodeDiscarded can veto removals", () => {
        const root = resetSandbox(`
          <div id="outlet">
            <span id="keep">KEEP</span>
            <span id="drop">DROP</span>
          </div>
        `);

        morph(root, `
          <div id="outlet">
            <span id="keep">KEEP</span>
          </div>
        `, {
          onBeforeNodeDiscarded(node) {
            // Prevent removal of #drop even though it's not in target
            return !(node.nodeType === 1 && node.id === "drop") ? true : false;
          }
        });

        assert(!!root.querySelector("#drop"), "Expected #drop to remain due to discard veto");
      });

      await test("11) preserveScroll restores element scrollTop/scrollLeft (best-effort)", () => {
        const root = resetSandbox(`
          <div id="outlet">
            <div id="scroller" data-rn-preserve-scroll style="height:40px; overflow:auto; border:1px solid #ddd;">
              <div style="height:200px;">CONTENT</div>
            </div>
          </div>
        `);

        const scroller = root.querySelector("#scroller");
        scroller.scrollTop = 60;
        scroller.scrollLeft = 0;

        morph(root, `
          <div id="outlet">
            <div id="scroller" data-rn-preserve-scroll style="height:40px; overflow:auto; border:1px solid #ddd;">
              <div style="height:200px;">CONTENT UPDATED</div>
            </div>
          </div>
        `, { preserveScroll: true });

        assert(scroller.scrollTop === 60, "Expected scrollTop to be restored to 60");
      });

      // Optional: show version info
      const v = el("div", {}, `Module version: ${morph.version}`);
      report.prepend(v);
    </script>
  </body>
</html>
```

### What this test page validates (at a glance)

| Test | Covers                                 |
| ---- | -------------------------------------- |
| 1    | `toElement()` single-root behavior     |
| 2    | `childrenOnly` root-attr skip          |
| 3    | keyed reuse identity (`data-key`)      |
| 4    | keyed moves + `onNodeMoved`            |
| 5    | static islands (`data-rn-nomorph`)     |
| 6    | `ignore(el)` skip predicate            |
| 7    | `diffClass` delta behavior             |
| 8    | `diffStyle` delta behavior             |
| 9    | `onBeforeNodeAdded` replace semantics  |
| 10   | `onBeforeNodeDiscarded` veto semantics |
| 11   | `preserveScroll` snapshot/restore      |

---

# **3. Manual Verification Tests (Focus/Selection)**

Focus and selection can be hard to test fully automatically because browsers restrict focus/selection changes in some contexts. These are still **critical** for real apps, so here are two manual tests.

## **3.1 Focus preservation**

1. Create an outlet containing an `<input>` and focus it.
2. Morph the outlet with markup that keeps the same input identity (same key/id and same tag).
3. Verify focus remains in the input after morph.

Suggested snippet to add to the page:

```js
const root = resetSandbox(`
  <div id="outlet">
    <input id="name" value="typing here" />
  </div>
`);
root.querySelector("#name").focus();

morph(root, `
  <div id="outlet">
    <input id="name" value="server value" />
  </div>
`, { preserveFocus: true, preserveActiveValue: true });
```

Expected:

* the input stays focused (best-effort)
* the live value behavior follows the module’s `INPUT` handler logic (see CHAPTER 6 / CHAPTER 9)

## **3.2 Forced overwrite while focused**

Add `data-rn-force-value` to the target input:

```html
<input id="name" data-rn-force-value value="server wins" />
```

Expected:

* the focused input’s `.value` gets overwritten to match the target

---

# **4. If a Test Fails: High-Signal Next Steps**

1. **Add tracing hooks** (`onNodeMoved`, `onNodeAdded`, `onNodeDiscarded`, `onBeforeMorphEl`)
   See **CHAPTER 9 — Debugging & Troubleshooting**

2. **Audit keys** for uniqueness and stability
   See **CHAPTER 9 §5.3** and **CHAPTER 13 §2**

3. **Confirm skip rules are on the target markup**
   See **CHAPTER 9 §6.1**

4. **Confirm you aren’t accidentally moving a live target Node**
   See **CHAPTER 12 §2.2**

---

# **5. Summary**

You now have a no-deps, browser-native conformance harness that validates the behaviors most likely to regress in production:

* keyed identity + moves
* hook semantics
* skip/island boundaries
* class/style diff behaviors
* scroll preservation

Keeping this file in your repo (and running it after template changes) is one of the simplest ways to make `rawnodelivedom` feel “enterprise-grade predictable.”

---

Reply: “Begin Chapter 16” to continue.
