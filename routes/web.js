"use strict";

// routes/web.js

import { Router } from "#Router";


/* -------------------------------------------------------------------------- */
/*  Home/Landing                                                              */
/* -------------------------------------------------------------------------- */

Router.get('/', (req, res, next) => {
     res.render('index')
});

Router.get("/favicon.ico", (req, res) => res.status(204).send());


Router.get("*", (req, res, next) => {
    const accept = String(req?.headers?.accept || "");

    if (!accept.includes("text/html")) {
        return next();
    }

    return res.status(404).render("errors.404", {
        title: "Page Not Found",
        message: "The requested documentation page could not be found.",
        docsVersion: "1.x",
        docsBase: "/docs/1.x",
        docsBasePath: "/docs/1.x",
        backUrl: "/docs/1.x",
        backLabel: "Back to Documentation",
    });
});

export default Router;
