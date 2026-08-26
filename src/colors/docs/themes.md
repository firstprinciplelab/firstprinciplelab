# Themes

A theme contains semantic roles, optional symbols, metadata, and an optional parent. Roles resolve to normal style definitions and can be rendered to every target.

Recommended roles are `error`, `warning`, `success`, `info`, `debug`, `muted`, `accent`, `link`, `heading`, and `code`. Applications may define additional names.

Theme validation reports unknown parents, invalid role definitions, missing common roles, and other diagnostics without mutating the active theme.
