"use strict";

// routes/web.js

import { Router } from "#Router";

import DocsViewController from "#controllers/DocsViewController.js";

Router.group({ prefix: "/docs/1.0/view", as: "docs.v1." }, () => {
    Router.get("/", [DocsViewController, "index"]).name("view.index");
    Router.get("/main-features", [DocsViewController, "mainFeatures"]).name("main-features");
    Router.get("/getting-started", [DocsViewController, "gettingStarted"]).name("getting-started");
    Router.get("/reactivity", [DocsViewController, "reactivity"]).name("reactivity");
    Router.get("/directives", [DocsViewController, "directives"]).name("directives");
    Router.get("/filters", [DocsViewController, "filters"]).name("filters");
    Router.get("/helpers", [DocsViewController, "helpers"]).name("helpers");
    Router.get("/components", [DocsViewController, "components"]).name("components");
    Router.get("/slots", [DocsViewController, "slots"]).name("slots");
});

export default Router;
