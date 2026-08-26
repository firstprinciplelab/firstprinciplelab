---
title: RawNode SDSPA — Route Groups, Names, Parameters, Middleware, and Authorization
description: Compose prefixes, route names, parameters, middleware, guards, and authorization for SDSPA routes
docPath: sdspa/routing/groups-and-middleware
docsSection: sdspa
tocDepth: 4
chapter: 25
group: routing-rendering
keywords: route groups, named routes, parameters, middleware, authorization
---

# Route Groups, Names, Parameters, Middleware, and Authorization

Route groups, names, parameters, middleware, and authorization remain RawNode Routes concerns and execute before SDSPA rendering.

## In this chapter

- Use `Router.group()` for shared prefixes, names, metadata, and middleware.
- Dynamic parameters are available to controller handlers and page data contexts.
- Register specific static routes before broad parameter or wildcard routes.
- Authorization must remain server-side; browser state is not an authority.

## Canonical example

```js
Router.group({ prefix: '/app', name: 'app.', middleware: ['auth'] }, (router) => {
  router.sdspa('/reports/:year', 'reports.show', {
    props: (req) => ({ year: req.params.year }),
  }).name('reports.show');
});
```

## How the contract executes

The application-facing declaration is normalized before request execution. A direct request and an accepted SDSPA navigation both reach the same server route. The server renders the destination, constructs or transforms it into an `SdspaPageDescriptor`, validates its security and compatibility contract, and returns the appropriate document, JSON, or HTML representation. The browser then applies the destination through the canonical state machine rather than through page-specific reinitialization code.

For this chapter, the important boundary is: **Route Groups, Names, Parameters, Middleware, and Authorization describes application intent; RawNode owns the repetitive infrastructure needed to execute that intent safely.**

## Production guidance

- Keep the server authoritative for routing, authorization, validation, status codes, redirects, and page data.
- Use one canonical browser client and avoid installing a second link/history owner.
- Declare required assets, modules, regions, and compatibility identities explicitly when they differ from inherited defaults.
- Run the relevant Studio doctor, validation, manifest, and browser acceptance checks before deployment.

## Common mistakes

- Treating a page as HTML only and omitting required assets, modules, head state, or region changes.
- Using different target or layout identities for direct requests and intercepted navigation.
- Copying internal descriptor plumbing into every application route instead of using the supported authoring surface.
- Assuming browser state can replace server authorization or tenant resolution.

## Related documentation

- [Conventional MVC — Router.get() with res.render() and res.docs()](/docs/1.x/sdspa/routing/conventional-mvc)
- [Studio Pages — registerSdspaPage() and Route Activation](/docs/1.x/sdspa/routing/register-sdspa-page)
- [RNV Pages](/docs/1.x/sdspa/rendering/rnv)
- [Markdown and Documentation View Formats](/docs/1.x/sdspa/rendering/markdown)

## Source authority

- `src/routes/http/Router.js`
- `src/routes/http/routing/RouteRegistrar.js`
