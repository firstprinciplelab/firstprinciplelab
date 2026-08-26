"use strict";

// routes/web.js

import { Router } from "#Router";

import './chat.js';
import HomeController from "#controllers/HomeController.js";
import AppController from "#controllers/App/AppController.js";

import { APP_ROUTE_META } from "#app/Support/Sdspa/AppShell.js";

const sdspaOptions = {
    prefix: "/app",
    name: "app.",

    /*
     * Keep this for an authenticated application.
     * For a public routing demonstration, replace it with middleware: [].
     */
    //middleware: ["auth"],

    /*
     * Propagated to every route declared inside this group.
     */
    meta: APP_ROUTE_META,
};

/* -------------------------------------------------------------------------- */
/*  Home/Landing                                                              */
/* -------------------------------------------------------------------------- */

Router.get("/", [HomeController, "index"]).name("home");

/* -------------------------------------------------------------------------- */
/* Chat                                                                       */
/* -------------------------------------------------------------------------- */

import "./chat.js";

/* -------------------------------------------------------------------------- */
/*  Documentation                                                             */
/* -------------------------------------------------------------------------- */

import "./docs.js";

import "./dashboard.js";
import "./sdspa-examples.js";

/* -------------------------------------------------------------------------- */
/*  Live                                                                      */
/* -------------------------------------------------------------------------- */

import "./live.js";

/* -------------------------------------------------------------------------- */
/*  Auth                                                                      */
/* -------------------------------------------------------------------------- */

import "./auth.js";

/* -------------------------------------------------------------------------- */
/*  Account                                                                    */
/* -------------------------------------------------------------------------- */

import "./account.js";
import './ws-smoke.js';

/* -------------------------------------------------------------------------- */
/* Persistent Vuexy SDSPA application                                         */
/* -------------------------------------------------------------------------- */

Router.group(sdspaOptions, (router) => {
    router.get("/dashboard", [AppController, "dashboard"]).name("dashboard");

    router.get("/customers", [AppController, "customers"]).name("customers");

    router.get("/orders", [AppController, "orders"]).name("orders");

    router.get("/reports", [AppController, "reports"]).name("reports");

    router.get("/settings/profile", [AppController, "profile"]).name("settings.profile");

    router.get("/settings/security", [AppController, "security"]).name("settings.security");
});

/* -------------------------------------------------------------------------- */
/* Fallback                                                                   */
/* -------------------------------------------------------------------------- */

Router.get('/auth', (req, res) => {
     const user = req.authUser || req.user || { name: 'Team' };
    return res.json({
        message: 'Authentication is required to access this resource.',
        user
    })
}).middleware('auth').name('auth.fallback');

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
