# RawNode Live Markdown — Full Examples

These examples target RawNode Live Markdown Enterprise v5.1.1 Phase 1.

## Included examples

1. **Markdown Counter** — Markdown state tokens, explicit actions, deferred model binding, and an embedded RNV control component.
2. **Markdown Contact Form** — nested model binding, `rn-submit`, server-side LiveForm validation, field errors, success state, and reset.
3. **Docs Search** — `format: 'docs'`, bounded search, SDSPA links, and a page-module keyboard enhancement.
4. **Nested Live Child** — a trusted `::live` block with a stable key and child-local state preserved across parent rerenders.

## Install into an application

Copy the contents of this directory into the matching application paths.

In production, allowlist the embedded child component:

```env
LIVE_MARKDOWN_LIVE_COMPONENT_ALLOW=markdown-child-counter
```

Then run:

```bash
node raw live:views:doctor
node raw live:publish-assets --clean   # only when serving copied public assets
node raw serve
```

Open:

```text
/examples/live-markdown/counter
/examples/live-markdown/contact
/examples/live-markdown/search
/examples/live-markdown/nested
```

## Current syntax

Markdown tokens use:

```md
[[count]]
[[contact]]
```

Embedded View components use:

```md
::live-counter-controls count=[[count]] step=[[step]] /
```

Embedded Live children use:

```md
::live name=markdown-child-counter key=child:primary props='{"title":"Persistent child"}' /
```

The Markdown file remains presentation content. Interactive directives such as `rn-click`, `rn-model.defer`, and `rn-submit` live in the embedded `.rnv` View components.
