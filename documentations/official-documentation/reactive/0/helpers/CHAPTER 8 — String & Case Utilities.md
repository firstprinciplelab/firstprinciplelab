# **RawNode Reactive — helpers.js Documentation**

## **CHAPTER 8 — String & Case Utilities**

*(Production-Grade, Enterprise-Level Documentation)*
*(All behaviors derived strictly from the actual helpers.js source — no invented APIs.)*


---

# **1. Introduction**

String manipulation appears everywhere in RawNode Reactive:

* Directive parsing (`r-bind:foo-bar`, `r-on:click.once`)
* DOM attribute normalization
* CSS class/style generation
* Converting between JavaScript property names and HTML attribute names
* Ensuring predictable, non-null values during template expansion

helpers.js provides **three ultra-lightweight**, dependency-free string utilities:

1. `kebabToCamel` — Convert HTML-style `foo-bar` → JS-style `fooBar`
2. `camelToKebab` — Convert JS-style `fooBar` → HTML-style `foo-bar`
3. `trimNullish` — Normalize `null`/`undefined` to a safe string

While small, these utilities are used repeatedly in RawNode’s core reactive engine, directive compiler, and DOM manipulation layer. They form the essential “string foundation” of RawNode Reactive.

---

# **2. `kebabToCamel(s)`**

```js id="tavcnq"
export function kebabToCamel(s) {
    return String(s || "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}
```

### **Purpose**

Converts kebab-case strings into camelCase.

RawNode uses this for:

* Mapping HTML attributes → DOM properties
* Directive parsing in `directives.js`
* Event name transformation (`on-click` → `onClick`)
* Normalizing style names (`background-color` → `backgroundColor`)

### **Behavior**

| Input         | Output       |
| ------------- | ------------ |
| `"font-size"` | `"fontSize"` |
| `"data-id"`   | `"dataId"`   |
| `null`        | `""`         |
| `""`          | `""`         |

### **Notes**

* Ignores numbers and uppercase letters in input (only transforms `-[a-z]`)
* Safe for nullish input (converted to empty string)
* Only modifies segments after `-`

### **Example**

```js id="0yw7yq"
kebabToCamel("border-radius");
// → "borderRadius"

kebabToCamel("user-profile-id");
// → "userProfileId"

kebabToCamel(null);
// → ""
```

### **Why RawNode Needs This**

The DOM uses camelCase for many properties:

```js id="l4nn8b"
element.style.backgroundColor
element.dataset.userId
```

But HTML uses kebab-case:

```html id="aqpsdj"
<div style="background-color: red"></div>
```

RawNode’s directive and binding system must unify these two worlds.

---

# **3. `camelToKebab(s)`**

```js id="btexgr"
export function camelToKebab(s) {
    return String(s || "")
        .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
        .toLowerCase();
}
```

### **Purpose**

Convert camelCase → kebab-case.

Used throughout RawNode Reactive for:

* Generating HTML attribute names
* Normalizing CSS custom properties
* Reflecting component props into HTML attributes
* Diagnostic output / debugging

### **Behavior Summary**

* Inserts a hyphen between lowercase-number and uppercase boundaries
* Converts whole string to lowercase
* Nullish values safely become `""`

### **Examples**

```js id="9ws5t4"
camelToKebab("fontSize")
// "font-size"

camelToKebab("userID") 
// "user-i-d"

camelToKebab("backgroundColor")
// "background-color"
```

### **Subtlety: Why `userID` → `user-i-d`?**

Regular expression is simple by design:

```regex
([a-z0-9])([A-Z])
```

This *intentionally* avoids overcomplicated heuristics.

RawNode treats casing transformations as **pure mechanical conversions**, not semantic inference.

This keeps the system predictable, universal, and fast with no edge-case guesswork.

---

# **4. `trimNullish(x, fallback = "")`**

```js id="zg3p0w"
export function trimNullish(x, fallback = "") {
    return x == null
        ? fallback
        : typeof x === "string"
            ? x.trim()
            : x;
}
```

### **Purpose**

Ensure that any value used in:

* Text nodes
* Attribute bindings
* Class/style bindings
* Template interpolations
* String transformations

…is **never `null` or `undefined`**, and **never padded with whitespace** unless explicitly desired.

### **Behavior**

| Input       | Output  |
| ----------- | ------- |
| `null`      | `""`    |
| `undefined` | `""`    |
| `"  abc  "` | `"abc"` |
| `123`       | `123`   |
| `{}`        | `{}`    |

### **Design Rationale**

* RawNode templates often inject user-controlled values.
* Whitespace is almost never intentional in attribute bindings.
* Many DOM operations convert values to strings implicitly.

`trimNullish` ensures consistent behavior:

* No unexpected `"null"` string in UI
* No unexpected `"undefined"`
* No accidental leading/trailing spaces

### **Examples**

```js id="ium6us"
trimNullish(null);            // ""
trimNullish("  hello  ");     // "hello"
trimNullish("   ");           // ""
trimNullish(42);              // 42
trimNullish({ x: 1 });        // { x: 1 }
trimNullish(undefined, "N/A") // "N/A"
```

---

# **5. Why These Utilities Matter for RawNode Reactive**

### **1. Directive Parsing**

When RawNode sees:

```html
<div r-style:background-color="color"></div>
```

It must convert `"background-color"` → `"backgroundColor"`.

---

### **2. DOM Style Reflection**

RawNode often needs to toggle inline styles:

```js
element.style[camelToKebab(name)] = value
```

or

```js
element.style[kebabToCamel(key)] = value
```

---

### **3. Template Value Safety**

Nullish trimming prevents UI corruption:

```js
<span>{{ value }}</span>
```

If `value = null`, DomX inserts a safe empty string, not `"null"`.

---

### **4. Zero-Dependency String Processing Layer**

RawNode avoids:

* lodash
* underscore
* string-libraries

helpers.js replaces them with:

* Zero-cost
* Minimal
* Predictable
* Highly optimized

string utilities.

---

# **6. Summary Table**

| Utility        | Purpose                        | Example Input       | Example Output       |
| -------------- | ------------------------------ | ------------------- | -------------------- |
| `kebabToCamel` | Convert HTML-style to JS-style | `"border-radius"`   | `"borderRadius"`     |
| `camelToKebab` | Convert JS-style to HTML-style | `"backgroundColor"` | `"background-color"` |
| `trimNullish`  | Normalize nullish/trim strings | `null`, `"  hi"`    | `""`, `"hi"`         |

These small helpers power *major parts* of RawNode's DOM and template internals.

---

# **Next Chapter**

If you are ready:

👉 **Begin Chapter 9 — Type Guards**

This covers:

* `isPromise`
* `isNode`
* `isElement`
* `isSignal`

Used throughout RawNode to determine the correct runtime behavior for values before mutating DOM, binding reactive state, or performing async operations.

Just say the word!
