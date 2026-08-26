---
title: RawNode SDSPA Cookbook — Form Submission and Validation
description: Handle SDSPA-aware forms and validation.
docPath: sdspa/cookbook/forms-and-validation
docsSection: sdspa-cookbook
tocDepth: 4
group: shells-transactions
keywords: cookbook, form submission and validation
---

# Form Submission and Validation

Submit a progressively enhanced form while retaining server validation authority.

## Result

This recipe produces a working **Form Submission and Validation** using the canonical server and browser runtime.

## Steps

1. Use a normal form action and method.
2. Enable only the form interception modes your application supports.
3. Return validation errors through the server response contract.
4. Focus the first invalid control after commit.

## Implementation

```html
<form method="post" action="/account/profile">
  <label>Email <input name="email" type="email" required></label>
  <button type="submit">Save</button>
</form>
```

## Verification

- Open the destination directly and confirm a complete document response.
- Navigate from another compatible page and confirm no manual refresh is required.
- Inspect `RawNode.sdspa.status()` and ensure the current page, assets, integrations, and state machine report the expected result.
- Run the relevant Studio validation and doctor commands before committing the recipe to production.

## Failure behavior

Required asset, module, region, security, or protocol failures must reject the navigation or trigger the configured hard-navigation fallback. The recipe must never leave a partially activated page marked ready.

## Related documentation

- [Transactional Documentation Sidebar](/docs/1.x/sdspa/cookbook/transactional-sidebar)
- [Page CSS and Browser Module](/docs/1.x/sdspa/cookbook/page-assets-and-module)
- [Authenticated SDSPA Area](/docs/1.x/sdspa/cookbook/authenticated-area)
- [Reactive Island](/docs/1.x/sdspa/cookbook/reactive-island)
