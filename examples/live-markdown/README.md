# RawNode Live Markdown examples

This application demonstrates the Phase 1 unified Live view renderer:

- `MarkdownCounter`: state interpolation, explicit actions, signed rerenders, and an embedded RNV control component.
- `DocsSearch`: docs-oriented Markdown delegated to `view.renderDocs()`, bounded Live search, a page module, keyboard navigation, and SDSPA metadata.
- `MarkdownParent`: a trusted `::live` block with a stable child key; the existing Live component tree preserves child state across parent Markdown rerenders.
- `resources/views/docs/live/markdown.md`: an official-documentation section authored as canonical `.md`.

Copy the example files into the equivalent application paths, register the route file, and allowlist embedded child components in production:

```env
LIVE_MARKDOWN_LIVE_COMPONENT_ALLOW=markdown-child-counter
```
