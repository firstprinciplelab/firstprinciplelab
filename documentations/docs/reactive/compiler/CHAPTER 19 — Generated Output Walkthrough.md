# **RawNode Reactive Compiler — `resources/assets/js/reactive/compiler/Compiler.js` Documentation**

## **CHAPTER 19 — Generated Output Walkthrough**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **19.1 Purpose of This Chapter**

This chapter shows what `Compiler.js` actually emits.

The compiler is easier to trust when you can read the generated JavaScript and understand how each AST node becomes runtime code.

You will see:

* the standard generated module wrapper
* how text is appended
* how escaped interpolation works
* how raw interpolation works
* how `@if` becomes JavaScript control flow
* how `@foreach` uses `ctx.__env.toEntries(...)`
* how layouts return `{ layout, sections }`
* how component nodes become `ctx.__env.renderComponent(...)`
* where `ctx`, `ctx.__env`, scopes, and generated temporary variables appear

This chapter is especially useful for debugging, snapshot testing, and maintaining the compiler.

---

# **19.2 The Standard Generated Wrapper**

Every compiled template starts with the same outer shape:

```js
export function render(ctx) {
  return async () => {
    let html = '';

    const __escape = (ctx && ctx.__env && typeof ctx.__env.escape === 'function')
      ? ctx.__env.escape
      : (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
          c === '&' ? '&amp;' :
          c === '<' ? '&lt;' :
          c === '>' ? '&gt;' :
          c === '"' ? '&quot;' :
          '&#039;'
        ));

    const sections = {};
    let layout = null;

    // template body is emitted here...

    if (layout) return { layout, sections };
    return html;
  };
}
```

The real compiler emits this as compact source lines, but the structure above is equivalent.

## **Key facts**

* `render(ctx)` does **not** render immediately.
* `render(ctx)` returns an **async function**.
* The async function returns:

  * `html` by default
  * `{ layout, sections }` if `layout` becomes truthy
* `__escape` is chosen at render time:

  * `ctx.__env.escape` if provided
  * otherwise a built-in fallback

---

# **19.3 Example 1 — Text + Escaped Interpolation**

## **19.3.1 Input AST**

```js
const ast = {
  children: [
    { type: "TEXT", value: "<h1>Hello, " },
    { type: "INTERPOLATION", value: "user.name" },
    { type: "TEXT", value: "</h1>" },
  ],
};
```

## **19.3.2 Important generated body**

The generated body will include code conceptually like this:

```js
html += `<h1>Hello, `;
html += __escape(
  (typeof (ctx.user?.name) === 'function'
    ? (ctx.user?.name)()
    : (ctx.user?.name))
);
html += `</h1>`;
```

## **19.3.3 Why `ctx.user?.name` appears**

The expression:

```js
user.name
```

is a simple dotted path.

So `transform("user.name")` uses the compiler’s optional-chaining fast path:

```js
ctx.user?.name
```

This avoids crashing if `ctx.user` is missing.

## **19.3.4 Runtime behavior**

```js
const ctx = {
  user: {
    name: "Ada <Admin>",
  },
};

const html = await render(ctx)();

console.log(html);
```

Output:

```html
<h1>Hello, Ada &lt;Admin&gt;</h1>
```

Because this is `INTERPOLATION`, the value is escaped.

---

# **19.4 Example 2 — Raw Interpolation**

## **19.4.1 Input AST**

```js
const ast = {
  children: [
    { type: "TEXT", value: "<div>" },
    { type: "RAW_INTERPOLATION", value: "trustedHtml" },
    { type: "TEXT", value: "</div>" },
  ],
};
```

## **19.4.2 Important generated body**

```js
html += `<div>`;
html += (
  (typeof (ctx.trustedHtml) === 'function'
    ? (ctx.trustedHtml)()
    : (ctx.trustedHtml)
  ) ?? ''
);
html += `</div>`;
```

## **19.4.3 Runtime behavior**

```js
const ctx = {
  trustedHtml: "<strong>Safe because I created it</strong>",
};

const html = await render(ctx)();

console.log(html);
```

Output:

```html
<div><strong>Safe because I created it</strong></div>
```

## **19.4.4 Safety rule**

Raw interpolation does **not** call `__escape`.

Use it only for trusted HTML.

---

# **19.5 Example 3 — Function / Signal Unwrapping**

## **19.5.1 Input AST**

```js
const ast = {
  children: [
    { type: "TEXT", value: "Count: " },
    { type: "INTERPOLATION", value: "count" },
  ],
};
```

## **19.5.2 Important generated body**

```js
html += `Count: `;
html += __escape(
  (typeof (ctx.count) === 'function'
    ? (ctx.count)()
    : (ctx.count))
);
```

## **19.5.3 Runtime behavior**

```js
const ctx = {
  count: () => 42,
};

const html = await render(ctx)();

console.log(html);
```

Output:

```html
Count: 42
```

The compiler treats functions as signal-like getters in interpolation contexts.

---

# **19.6 Example 4 — `@if`, `@elseif`, and `@else`**

Control flow directives emit JavaScript block fragments.

That means AST structure matters.

## **19.6.1 Input AST**

```js
const ast = {
  children: [
    {
      type: "DIRECTIVE",
      name: "if",
      args: "isAdmin",
      children: [
        { type: "TEXT", value: "<p>Admin</p>" },

        {
          type: "DIRECTIVE",
          name: "elseif",
          args: "isEditor",
        },

        { type: "TEXT", value: "<p>Editor</p>" },

        {
          type: "DIRECTIVE",
          name: "else",
        },

        { type: "TEXT", value: "<p>User</p>" },
      ],
    },
  ],
};
```

## **19.6.2 Important generated body**

```js
if (
  (typeof (ctx.isAdmin) === 'function'
    ? (ctx.isAdmin)()
    : (ctx.isAdmin))
) {
  html += `<p>Admin</p>`;
} else if (
  (typeof (ctx.isEditor) === 'function'
    ? (ctx.isEditor)()
    : (ctx.isEditor))
) {
  html += `<p>Editor</p>`;
} else {
  html += `<p>User</p>`;
}
```

## **19.6.3 Runtime behavior**

```js
await render({ isAdmin: true, isEditor: false })();
// "<p>Admin</p>"

await render({ isAdmin: false, isEditor: true })();
// "<p>Editor</p>"

await render({ isAdmin: false, isEditor: false })();
// "<p>User</p>"
```

## **19.6.4 Important gotcha**

`elseif` and `else` are **marker directives**.

They do not process their own children. They emit block syntax into the surrounding `@if` body.

So your AST parser should place branch content after the marker node in the same `children` array.

---

# **19.7 Example 5 — `@foreach` with Local Scope**

## **19.7.1 Input AST**

```js
const ast = {
  children: [
    { type: "TEXT", value: "<ul>" },

    {
      type: "DIRECTIVE",
      name: "foreach",
      args: "items as $index => $item",
      children: [
        { type: "TEXT", value: "<li>" },
        { type: "INTERPOLATION", value: "$index" },
        { type: "TEXT", value: ": " },
        { type: "INTERPOLATION", value: "$item.name" },
        { type: "TEXT", value: "</li>" },
      ],
    },

    { type: "TEXT", value: "</ul>" },
  ],
};
```

## **19.7.2 Important generated body**

Conceptually:

```js
html += `<ul>`;

{
  const __entries_0 = ctx.__env.toEntries(ctx.items);

  for (const [index, item] of __entries_0) {
    html += `<li>`;

    html += __escape(
      (typeof (index) === 'function' ? (index)() : (index))
    );

    html += `: `;

    html += __escape(
      (typeof (item?.name) === 'function'
        ? (item?.name)()
        : (item?.name))
    );

    html += `</li>`;
  }
}

html += `</ul>`;
```

The actual internal variable suffix may differ depending on what came before it, but the structure is the same.

## **19.7.3 Why `$item.name` becomes `item?.name`**

During `@foreach` compilation, the compiler registers loop variables as locals.

For:

```blade
items as $index => $item
```

it registers:

```text
$index
index
$item
item
```

So inside the loop:

```js
$item.name
```

does **not** become:

```js
ctx.item?.name
```

It becomes:

```js
item?.name
```

## **19.7.4 Required runtime hook**

`@foreach` requires:

```js
ctx.__env.toEntries(collection)
```

Example:

```js
const ctx = {
  items: [{ name: "A" }, { name: "B" }],
  __env: {
    toEntries(value) {
      if (Array.isArray(value)) return value.entries();
      if (value && typeof value === "object") return Object.entries(value);
      return [];
    },
  },
};
```

---

# **19.8 Example 6 — `@forelse` Empty Branch**

## **19.8.1 Input AST**

```js
const ast = {
  children: [
    {
      type: "DIRECTIVE",
      name: "forelse",
      args: "items as $item",
      children: [
        { type: "TEXT", value: "<p>" },
        { type: "INTERPOLATION", value: "$item.name" },
        { type: "TEXT", value: "</p>" },
      ],
      emptyChildren: [
        { type: "TEXT", value: "<p>No items.</p>" },
      ],
    },
  ],
};
```

## **19.8.2 Important generated body**

Conceptually:

```js
{
  const __entries_0 = ctx.__env.toEntries(ctx.items);
  let __hasAny_1 = false;

  for (const [__k_2, item] of __entries_0) {
    __hasAny_1 = true;

    html += `<p>`;
    html += __escape(
      (typeof (item?.name) === 'function'
        ? (item?.name)()
        : (item?.name))
    );
    html += `</p>`;
  }

  if (!__hasAny_1) {
    html += `<p>No items.</p>`;
  }
}
```

## **19.8.3 Runtime behavior**

```js
const ctx = {
  items: [],
  __env: {
    toEntries(value) {
      if (Array.isArray(value)) return value.entries();
      return Object.entries(value ?? {});
    },
  },
};

const html = await render(ctx)();

console.log(html);
```

Output:

```html
<p>No items.</p>
```

---

# **19.9 Example 7 — Layouts with `@extends`, `@section`, and `@yield`**

Layouts are not applied automatically by the compiler.

Instead, child views return layout metadata.

---

## **19.9.1 Child view AST**

```js
const childAst = {
  children: [
    {
      type: "DIRECTIVE",
      name: "extends",
      args: "'layouts.app'",
    },

    {
      type: "DIRECTIVE",
      name: "section",
      args: "'content'",
      children: [
        { type: "TEXT", value: "<main>" },
        { type: "INTERPOLATION", value: "title" },
        { type: "TEXT", value: "</main>" },
      ],
    },
  ],
};
```

## **19.9.2 Important generated body for child**

```js
layout = 'layouts.app';

{
  const __secName_0 = String('content' ?? '');
  let __secBuf_1 = '';

  __secBuf_1 += `<main>`;
  __secBuf_1 += __escape(
    (typeof (ctx.title) === 'function'
      ? (ctx.title)()
      : (ctx.title))
  );
  __secBuf_1 += `</main>`;

  sections[__secName_0] = __secBuf_1;
}

if (layout) return { layout, sections };
return html;
```

## **19.9.3 Child render result**

```js
const result = await childRender({ title: "Home" })();

console.log(result);
```

Result:

```js
{
  layout: "layouts.app",
  sections: {
    content: "<main>Home</main>"
  }
}
```

---

## **19.9.4 Layout AST**

```js
const layoutAst = {
  children: [
    { type: "TEXT", value: "<body>" },

    {
      type: "DIRECTIVE",
      name: "yield",
      args: "'content', '<p>Fallback</p>'",
    },

    { type: "TEXT", value: "</body>" },
  ],
};
```

## **19.9.5 Important generated body for layout**

```js
html += `<body>`;

{
  const __yieldName_0 = String('content' ?? '');
  const __parent = sections[__yieldName_0] || '';
  const __child =
    (ctx.__sections && ctx.__sections[__yieldName_0] != null)
      ? ctx.__sections[__yieldName_0]
      : null;

  let __val =
    (__child != null && __child !== '')
      ? __child
      : (__parent || '<p>Fallback</p>');

  if (
    __child != null &&
    __child !== '' &&
    __parent &&
    String(__child).includes("\u0000__RN_PARENT__\u0000")
  ) {
    __val = String(__child)
      .split("\u0000__RN_PARENT__\u0000")
      .join(__parent);
  }

  html += (__val || '');
}

html += `</body>`;
```

## **19.9.6 Layout runtime step**

Your runtime passes child sections into the layout as:

```js
const layoutCtx = {
  ...ctx,
  __sections: childResult.sections,
};
```

Then:

```js
const html = await layoutRender(layoutCtx)();
```

Output:

```html
<body><main>Home</main></body>
```

---

# **19.10 Example 8 — `@parent` Section Merging**

## **19.10.1 Parent layout section**

```js
const layoutAst = {
  children: [
    {
      type: "DIRECTIVE",
      name: "section",
      args: "'scripts'",
      closer: "show",
      children: [
        { type: "TEXT", value: "<script src=\"base.js\"></script>" },
      ],
    },
  ],
};
```

## **19.10.2 Child section with `@parent`**

```js
const childAst = {
  children: [
    {
      type: "DIRECTIVE",
      name: "extends",
      args: "'layouts.app'",
    },

    {
      type: "DIRECTIVE",
      name: "section",
      args: "'scripts'",
      children: [
        {
          type: "DIRECTIVE",
          name: "parent",
        },
        { type: "TEXT", value: "<script src=\"page.js\"></script>" },
      ],
    },
  ],
};
```

## **19.10.3 What `@parent` emits**

`@parent` appends a hidden sentinel token:

```js
html += "\u0000__RN_PARENT__\u0000";
```

Inside the child section, the section value becomes conceptually:

```html
\u0000__RN_PARENT__\u0000<script src="page.js"></script>
```

## **19.10.4 How the layout resolves it**

When the layout’s `@section(..., closer: "show")` resolves child content, it checks whether the child section includes the parent token.

If it does, it replaces the token with the layout’s section content.

Final output:

```html
<script src="base.js"></script><script src="page.js"></script>
```

---

# **19.11 Example 9 — Component Nodes**

Component nodes are not directives.

They have:

```js
type: "COMPONENT"
```

and compile through `compileComponent(...)`.

---

## **19.11.1 Input AST**

```js
const ast = {
  children: [
    {
      type: "COMPONENT",
      name: "Alert",
      attrs: 'title="Notice" :level="level"',
      children: [
        {
          type: "COMPONENT",
          name: "slot",
          attrs: 'name="header"',
          children: [
            { type: "TEXT", value: "<strong>" },
            { type: "INTERPOLATION", value: "heading" },
            { type: "TEXT", value: "</strong>" },
          ],
        },

        { type: "TEXT", value: "<p>" },
        { type: "INTERPOLATION", value: "message" },
        { type: "TEXT", value: "</p>" },
      ],
    },
  ],
};
```

---

## **19.11.2 Important generated structure**

Conceptually, the compiler emits:

```js
const __props_0 = {
  title: "Notice",
  level: (
    typeof (ctx.level) === 'function'
      ? (ctx.level)()
      : (ctx.level)
  )
};

const __slot_header_2 = await (async () => {
  let html = '';

  html += `<strong>`;
  html += __escape(
    (typeof (ctx.heading) === 'function'
      ? (ctx.heading)()
      : (ctx.heading))
  );
  html += `</strong>`;

  return html;
})();

const __slots_1 = {
  "header": __slot_header_2
};

const __default_3 = await (async () => {
  let html = '';

  html += `<p>`;
  html += __escape(
    (typeof (ctx.message) === 'function'
      ? (ctx.message)()
      : (ctx.message))
  );
  html += `</p>`;

  return html;
})();

html += await ctx.__env.renderComponent(
  'Alert',
  __props_0,
  __slots_1,
  __default_3,
  ctx
);
```

The exact variable suffixes depend on compilation order.

---

## **19.11.3 Required runtime hook**

The runtime must implement:

```js
ctx.__env.renderComponent(name, props, slots, defaultHtml, ctx)
```

Example:

```js
const ctx = {
  level: "warning",
  heading: "Careful",
  message: "This action cannot be undone.",
  __env: {
    async renderComponent(name, props, slots, defaultHtml) {
      return `
        <div class="alert alert-${props.level}">
          <header>${slots.header || ""}</header>
          <section>${defaultHtml}</section>
        </div>
      `;
    },
  },
};
```

---

# **19.12 Example 10 — `@props` Generated Behavior**

`@props(...)` is used inside component templates to define defaults and consume attributes.

## **19.12.1 Input AST**

```js
const ast = {
  children: [
    {
      type: "DIRECTIVE",
      name: "props",
      args: "(['title' => 'Untitled', size => 'md'])",
    },

    { type: "TEXT", value: "<h1>" },
    { type: "INTERPOLATION", value: "title" },
    { type: "TEXT", value: "</h1>" },
  ],
};
```

## **19.12.2 Important generated body**

Conceptually:

```js
{
  const __rn_d = ctx;

  if (__rn_d["title"] === undefined) __rn_d["title"] = 'Untitled';
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) {
    __rn_d.$attributes.forget("title");
  }
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) {
    __rn_d.attributes.forget("title");
  }

  if (__rn_d["size"] === undefined) __rn_d["size"] = 'md';
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) {
    __rn_d.$attributes.forget("size");
  }
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) {
    __rn_d.attributes.forget("size");
  }
}

html += `<h1>`;
html += __escape(
  (typeof (ctx.title) === 'function'
    ? (ctx.title)()
    : (ctx.title))
);
html += `</h1>`;
```

## **19.12.3 Runtime behavior**

If `ctx.title` is missing:

```js
ctx.title = "Untitled";
```

If `ctx.title` already exists, it is not overwritten.

If an attribute bag exists, consumed props are removed through:

```js
forget("title")
forget("size")
```

---

# **19.13 Example 11 — `@class` Generated Behavior**

`@class(...)` is designed to emit an entire `class="..."` attribute fragment.

## **19.13.1 Input AST**

```js
const ast = {
  children: [
    { type: "TEXT", value: "<button" },

    {
      type: "DIRECTIVE",
      name: "class",
      args: "(['btn' => true, 'active' => isActive])",
    },

    { type: "TEXT", value: ">Click</button>" },
  ],
};
```

## **19.13.2 Important generated body**

Conceptually:

```js
html += `<button`;

{
  try {
    const _classes = {
      'btn': true,
      'active': ctx.isActive
    };

    const _clsList = [];

    for (const [cls, active] of Object.entries(_classes)) {
      const isActive =
        (typeof active === 'function') ? active() : active;

      if (isActive) _clsList.push(cls);
    }

    if (_clsList.length > 0) {
      html += ' class="' + _clsList.join(' ') + '"';
    }
  } catch (e) {
    console.error("Error in @class directive:", e);
  }
}

html += `>Click</button>`;
```

## **19.13.3 Important gotcha**

`@class` appends a full `class="..."` attribute.

So this can create duplicate attributes:

```html
<button class="btn" @class(['active' => isActive])>
```

Prefer:

```html
<button @class(['btn' => true, 'active' => isActive])>
```

---

# **19.14 Example 12 — `@json` and `@jsondd`**

## **19.14.1 `@json` AST**

```js
const ast = {
  children: [
    {
      type: "DIRECTIVE",
      name: "json",
      args: "payload",
    },
  ],
};
```

## **19.14.2 Important generated body**

```js
html += (ctx.__env && ctx.__env.json)
  ? ctx.__env.json(ctx.payload)
  : JSON.stringify(ctx.payload);
```

## **19.14.3 `@jsondd` generated body**

```js
html += '<pre>' + (
  (ctx.__env && ctx.__env.json)
    ? ctx.__env.json(ctx.payload)
    : JSON.stringify(ctx.payload)
) + '</pre>';
```

## **19.14.4 Production rule**

Provide `ctx.__env.json` if JSON is emitted into HTML.

The fallback is `JSON.stringify(...)`, not an HTML-safe JSON encoder.

---

# **19.15 Example 13 — `@macro` and `@call`**

## **19.15.1 Input AST**

```js
const ast = {
  children: [
    {
      type: "DIRECTIVE",
      name: "macro",
      args: "'badge', $text",
      children: [
        { type: "TEXT", value: "<span class=\"badge\">" },
        { type: "INTERPOLATION", value: "$text" },
        { type: "TEXT", value: "</span>" },
      ],
    },

    {
      type: "DIRECTIVE",
      name: "call",
      args: "badge('New')",
    },
  ],
};
```

## **19.15.2 Important generated body**

```js
const badge = async (text) => {
  let _out = '';

  _out += `<span class="badge">`;
  _out += __escape(
    (typeof (text) === 'function'
      ? (text)()
      : (text))
  );
  _out += `</span>`;

  return _out;
};

html += await (badge('New'));
```

## **19.15.3 Why `badge` is not rewritten to `ctx.badge`**

`compileMacro(...)` registers the macro name as a local before body/call compilation continues.

So:

```js
badge('New')
```

stays:

```js
badge('New')
```

instead of:

```js
ctx.badge('New')
```

---

# **19.16 Example 14 — `@island`**

## **19.16.1 Input AST**

```js
const ast = {
  children: [
    {
      type: "DIRECTIVE",
      name: "island",
      args: "'profile-card'",
      children: [
        { type: "TEXT", value: "<section>Profile</section>" },
      ],
    },
  ],
};
```

## **19.16.2 Important generated body**

```js
{
  const __island_0 = 'profile-card';
  html += '<div data-rn-island="' + String(__island_0 ?? '') + '">';
  html += `<section>Profile</section>`;
  html += '</div>';
}
```

## **19.16.3 Output**

```html
<div data-rn-island="profile-card"><section>Profile</section></div>
```

## **19.16.4 Important boundary**

The compiler only emits the marker.

It does **not** hydrate the island.

Hydration belongs to another runtime layer.

---

# **19.17 How to Snapshot-Test Generated Output**

Because the compiler returns source code as a string, it is very testable.

## **19.17.1 Normalize generated output**

```js
function normalizeSource(source) {
  return source
    .replace(/\s+/g, " ")
    .trim();
}
```

## **19.17.2 Example test**

```js
import { Compiler } from "./Compiler.js";

const ast = {
  children: [
    { type: "TEXT", value: "Hello " },
    { type: "INTERPOLATION", value: "name" },
  ],
};

const source = new Compiler(ast).compile();

if (!source.includes("export function render(ctx)")) {
  throw new Error("Compiled output must export render(ctx)");
}

if (!source.includes("return async () =>")) {
  throw new Error("Compiled render must return async closure");
}

if (!source.includes("ctx.name")) {
  throw new Error("Expected name to be rewritten to ctx.name");
}
```

## **19.17.3 Snapshot both source and render result**

```js
const source = new Compiler(ast).compile();
const mod = await importModuleFromSource(source);

const html = await mod.render({ name: "Ada" })();

console.log({
  source,
  html,
});
```

Testing both catches two classes of bugs:

* bad code generation
* bad runtime behavior

---

# **19.18 Reading Generated Code: What to Look For**

When inspecting generated source, search for these patterns.

| Pattern                                      | Meaning                         |            |                     |
| -------------------------------------------- | ------------------------------- | ---------- | ------------------- |
| `export function render(ctx)`                | ESM output wrapper              |            |                     |
| `return async () =>`                         | Async render closure            |            |                     |
| `let html = ''`                              | Main output buffer              |            |                     |
| `const __escape =`                           | Escaping selection              |            |                     |
| `const sections = {}`                        | Layout/section storage          |            |                     |
| `let layout = null`                          | Layout mode flag                |            |                     |
| `ctx.__env.`                                 | Runtime hook dependency         |            |                     |
| `ctx.__env.toEntries`                        | Loop dependency                 |            |                     |
| `ctx.__env.renderComponent`                  | Component dependency            |            |                     |
| `ctx.__sections`                             | Layout child section dependency |            |                     |
| `ctx.$slots                                  |                                 | ctx.slots` | Slot bag dependency |
| `\u0000__RN_PARENT__\u0000`                  | `@parent` section placeholder   |            |                     |
| `console.error("Error in @class directive:"` | Runtime class directive guard   |            |                     |
| `console.error("Error in @style directive:"` | Runtime style directive guard   |            |                     |

---

# **19.19 Summary**

The generated code is intentionally readable.

Once you understand the output patterns, the compiler becomes much easier to debug:

* text nodes append template literals
* escaped interpolations call `__escape(unwrap(expr))`
* raw interpolations append `unwrap(expr) ?? ''`
* simple paths become optional-chained `ctx.*` access
* loops depend on `ctx.__env.toEntries(...)`
* components depend on `ctx.__env.renderComponent(...)`
* layouts return `{ layout, sections }`
* `@parent` is string-token substitution
* macros compile into async local functions
* custom directives append expression output into the active buffer

The best debugging habit is simple:

```js
console.log(new Compiler(ast).compile());
```

Read the generated module. It tells you exactly what the runtime will execute.

---

Reply: **“Begin Chapter 20”** to continue.
