"use strict";

// routes/web.js

import { Router } from "#Router";
import HomeController from "#controllers/HomeController.js";

/* -------------------------------------------------------------------------- */
/*  Home/Landing                                                              */
/* -------------------------------------------------------------------------- */

Router.get("/", [HomeController, "index"]).name("home");



/* -------------------------------------------------------------------------- */
/*  Auth                                                                      */
/* -------------------------------------------------------------------------- */

import "./auth/index.js";


/* -------------------------------------------------------------------------- */
/*  Apps                                                                      */
/* -------------------------------------------------------------------------- */

import "./apps/index.js";



/* -------------------------------------------------------------------------- */
/*  POS                                                                      */
/* -------------------------------------------------------------------------- */

import "./pos/index.js";

/* -------------------------------------------------------------------------- */
/* Chat                                                                       */
/* -------------------------------------------------------------------------- */


// import "./chat.js";

/* -------------------------------------------------------------------------- */
/*  Documentation                                                             */
/* -------------------------------------------------------------------------- */


// <rawnode:rawmongo-official-docs>
import './official-docs/rawmongo.js';
// </rawnode:rawmongo-official-docs>

/* RAWNODE_SDSPA_DOCS_ROUTE_IMPORT_START */
import "./sdspa-docs.js";
/* RAWNODE_SDSPA_DOCS_ROUTE_IMPORT_END */

/* RAWNODE_VIEW_DOCS_ROUTE_IMPORT_START */
import "./view-docs.js";
/* RAWNODE_VIEW_DOCS_ROUTE_IMPORT_END */


/* -------------------------------------------------------------------------- */
/*  Live                                                                      */
/* -------------------------------------------------------------------------- */

// import "./live.js";


/* -------------------------------------------------------------------------- */
/*  Account                                                                    */
/* -------------------------------------------------------------------------- */

// import "./account.js";
// import './ws-smoke.js';

/* -------------------------------------------------------------------------- */
/* Persistent Vuexy SDSPA application                                         */
/* -------------------------------------------------------------------------- */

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
