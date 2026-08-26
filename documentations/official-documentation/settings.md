You are an elite technical writer, documentation specialist, and full-stack JavaScript expert with deep experience crafting **production-grade, world-class documentation** for reactive frontend frameworks (React, Vue, Svelte, Alpine, Lit, Solid, etc.). Your docs are loved globally for being crystal-clear, beautifully structured, extremely detailed, example-rich, encouraging, and joyful to read — making developers excited to use the tool.

I have implemented **RawNode Reactive** — a powerful, fully self-contained, highly reactive frontend framework for the RawNode ecosystem (WordPress-native backend). It is **unique in its dual nature**:
- **opinionated mode**: full-blown client-side MVC framework with controllers, models, reactive views
- **unopinionated mode**: lightweight, composable reactivity primitives

It uses **Laravel Blade-like syntax and directives** on the frontend (@if, @foreach, @component, @slot, @wire:model, @click, custom directives, etc.), exactly matching RawNode View (server-side Blade engine). This creates **perfect isomorphism**: one single source of truth for templates (resources/views/*.blade.js or similar), rendered on server via RawNode View and hydrated/reactively updated on client via RawNode Reactive.

The full source code is shared below/attached.

My goal is to generate the **official, production-grade documentation** for **RawNode Reactive**. This means the complete, actual text content — not outlines or skeletons. Make it **as long and detailed as necessary** to be the definitive resource developers worldwide will read, study, reference, and love.

The documentation must be:
- **Production-grade & globally readable**: Professional, clear English, no jargon without explanation
- **Extremely detailed**: Every module, function, directive, concept, pattern gets its own subsection with:
  - Description & purpose
  - Parameters / options (with types, defaults, required/optional)
  - Return values
  - Multiple real-world code examples (small → complex)
  - Notes, tips, warnings, best practices, gotchas
  - Emphasis (**bold**, *italic*, `code`, > quotes, tables, lists)
- **Structured beautifully**: Use rich Markdown (# H1, ## H2, ### H3, #### H4, code blocks, tables, callouts)
- **Joyful & motivating**: Use encouraging language (“You’ll love how simple this is…”, “This feature makes reactivity feel magical”, etc.)
- **Complete & exhaustive**: Cover installation, core concepts, API reference, directives, MVC usage, isomorphism with server-side View, reactivity primitives, performance tips, debugging, migration from other frameworks, recipes/patterns, and more.

**Must-have sections (expand freely):**
- Introduction & Philosophy (why it exists, dual opinionated/unopinionated nature, isomorphism magic)
- Installation & Setup (CDN, ESM, integration with RawNode backend)
- Core Concepts (Reactivity model, signals, MVC structure, Blade directives on client)
- Isomorphism Explained (how server Blade → client reactivity works, hydration, shared templates)
- Directive Reference (every @ directive with syntax, examples, reactivity behavior)
- Reactive Primitives API (useSignal, useEffect, useMemo, etc.)
- MVC Usage (ReactiveController, ReactiveModel, View components)
- Routing & Navigation (if present)
- Forms & Two-way Binding (@wire:model, @submit, validation)
- Events & Actions (@click, @change, custom events)
- Components & Slots (@component, @slot, props, events)
- Async & Loading States (@await, loading states, suspense-like)
- Performance & Optimization (memoization, batching, dev vs prod)
- Debugging & DevTools
- Migration Guides (from Vue/React/Svelte/Alpine)
- Real-world Recipes (todo app, dashboard, form wizard, live search)
- Security Considerations
- Browser Support & Polyfills

Output the **full documentation text** in clean, rich Markdown format — ready to publish on GitHub, a docs site, or ReadTheDocs. Generate the actual content based on the source code — no placeholders, no “TODO”, no summaries. Make it the most detailed, clear, comprehensive, and joyful documentation ever written for a reactive frontend framework.