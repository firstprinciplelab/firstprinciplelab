**Documentation Creation Prompt: reactivity.js (RawNode Reactive Module)**

**Objective:** Create comprehensive, production-ready documentation for **reactivity.js**, the zero-dependency template and reactive DOM module of the **RawNode Reactive** framework. The documentation must be **factually based on the actual API and features** of the `reactivity.js` module, not on assumptions about similar libraries.

**Core Constraint:**
`reactivity.js` is built with **100% zero external dependencies**—no runtime libraries, no development dependencies. This is its defining characteristic.

---

**Required Documentation Structure:**

### **1. Introduction & Core Philosophy**
*   Describe the purpose of `reactivity.js` in your own words. What problem does it solve?
*   Explain the **zero-dependency philosophy**. Why was this design choice made, and what are the benefits?
*   Clarify its relationship to the broader RawNode Reactive framework (is it standalone? required?).

### **2. Installation & Setup**
*   How do developers get and include the `reactivity.js` module in a project?
*   Provide the **exact** methods for inclusion (e.g., specific script tag, import statement, file path).
*   Are there any prerequisites or compatibility requirements?

### **3. Core Concepts & Basic Usage**
*   What is the primary API? (e.g., a global function, a tagged template, a factory function).
*   Show the absolute **simplest, "Hello World" example** using the actual, correct syntax.
*   Explain the fundamental model: how does one create a template/element/component?

### **4. Detailed Feature Documentation**
*   **List and explain every main feature** of `reactivity.js` systematically.
*   For **each feature** (e.g., interpolation, conditional logic, loops, event handling, attribute binding):
    *   **Name the feature** correctly (e.g., "Dynamic Text Binding", "List Rendering").
    *   **Document the exact syntax** used (e.g., `{{value}}`, `#if`, `@click`, `:class`).
    *   Provide **multiple, runnable code examples** showing the feature in isolation and in context.
    *   Explain **what it does** and **how to use it**.
    *   (Optional) Briefly note **how this feature is implemented without dependencies**, if it highlights the library's design.

### **5. Component Model (If Applicable)**
*   How does `reactivity.js` enable reusability and composition?
*   Document the **exact method** for creating components (functions, classes, objects?).
*   How are properties/data passed to them?
*   How do they manage their own internal state, if at all?
*   Provide a complete, realistic component example.

### **6. Reactivity & State Management**
*   How does `reactivity.js` achieve reactivity? (e.g., observables, signals, proxy objects, manual updates).
*   Document the **exact API** for declaring and updating reactive state.
*   How does the DOM update when state changes?

### **7. API Reference**
*   Provide a complete list of every function, method, or object exported by `reactivity.js`.
*   For each item in the API:
    *   **Signature:** `functionName(param1: type, param2: type): returnType`
    *   **Description:** What it does.
    *   **Parameters:** Description of each parameter.
    *   **Returns:** What it returns.
    *   **Example:** A short, clear code snippet showing its use.

### **8. Advanced Patterns & Integration**
*   How can `reactivity.js` be extended or used in advanced ways?
*   How does it integrate with vanilla DOM APIs and native Web Components?
*   How is it used for common tasks like fetching data or handling routing (if applicable)?

### **9. Performance & Best Practices**
*   What is the final bundle size? Provide the numbers.
*   What are the recommended patterns for structuring a project using `reactivity.js`?
*   What are common pitfalls or mistakes to avoid?
*   Are there any specific debugging tips?

### **10. Examples Gallery**
*   Build from simple to complex:
    *   Example 1: A static element.
    *   Example 2: An interactive element (like a button with a counter).
    *   Example 3: A form with input binding.
    *   Example 4: A dynamic list.
    *   Example 5: A composite component (like a todo list item).
    *   Example 6: A complete mini-application.

---

**Style & Delivery Guidelines:**
*   **Tone:** Informative, practical, and confident. Avoid hype; let the features speak for themselves.
*   **Audience:** Assume basic HTML/CSS/JS knowledge. The doc should onboard newcomers and serve as a complete reference for experienced users.
*   **Structure:** The documentation should be modular and navigable. Use clear headings and subheadings.
*   **Examples:** Every concept **must** be illustrated with a runnable code example. Examples should be concise, focused, and well-commented.
*   **Accuracy:** **DO NOT INVENT SYNTAX, FEATURES, OR API DETAILS.** If a typical feature (like loops) doesn't exist in `reactivity.js`, do not document it. Only document what is **actually present**.
*   **Highlight:** Weave the "zero-dependency" advantage into the narrative where it naturally explains design decisions or benefits.

---

**Final Instruction:**
Begin by **accurately describing** the `reactivity.js` module as it exists. Use the structure above as a guide to ensure completeness, but **let the actual library's API dictate the content of each section.** Proceed step-by-step, grounding every statement in fact.

---