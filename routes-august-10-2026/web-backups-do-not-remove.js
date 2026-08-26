"use strict";

// routes/web.js

import { Router } from "#Router";

import registerAccountSettingsSdspaRoute from './sdspa/account-settings.js';


  import DocumentationPage from '#app/Sdspa/Pages/DocumentationPage.js';


  import DocumentationLayout from '../app/Sdspa/Layouts/DocumentationLayout.js';

  import registerCounterSdspaRoute from './sdspa/counter.js';
  import registerRestaurantsSdspaRoute from './sdspa/restaurants.js';
  import registerDiscoverSdspaRoute from './sdspa/discover.js';



// import './chat.js';
import HomeController from "#controllers/HomeController.js";
import AppController from "#controllers/App/AppController.js";

import { APP_ROUTE_META } from "#app/Support/Sdspa/AppShell.js";

import Register from '#app/Live/Auth/Register.js';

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

import './sdspa/index.js';

Router.get("/", [HomeController, "index"]).name("home");


Router.live('/signup',Register);

registerCounterSdspaRoute(Router);
registerRestaurantsSdspaRoute(Router);
registerDiscoverSdspaRoute(Router);

/*
 * Create the ready-to-use normalized page contract.
 */
const page =
  new DocumentationPage();

Router.spa(
  page.path,
  page.view,
  {
    /*
     * SDSPA page identity.
     */
    name:
      page.id,


      /*
     * This is the Router.spa() equivalent
     * of calling res.docs().
     *
     * Use "docs", not "markdown", when you
     * want the specialized documentation
     * Markdown pipeline.
     */
    format:
      'docs',

    /*
     * Execute DocumentationPage.data().
     */
    // props: async (req, res) => {
    //   return page.resolveData({
    //     app:
    //       req?.app
    //       || res?.app
    //       || null,

    //     request:
    //       req,

    //     params:
    //       req?.params
    //       || {},

    //     query:
    //       req?.query
    //       || {},

    //     signal:
    //       req?.signal
    //       || null,
    //   });
    // },

    /*
     * Execute DocumentationPage.title().
     *
     * The third argument is the data returned
     * by the props resolver above.
     */
    // title: async (
    //   req,
    //   res,
    //   data,
    // ) => {
    //   return page.resolveTitle({
    //     app:
    //       req?.app
    //       || res?.app
    //       || null,

    //     request:
    //       req,

    //     params:
    //       req?.params
    //       || {},

    //     query:
    //       req?.query
    //       || {},

    //     signal:
    //       req?.signal
    //       || null,

    //     data,
    //   });
    // },

    /*
     * Page-owned SDSPA configuration.
     */
    layout:
      page.layout,

    target:
      page.target,

    layoutTarget:
      page.layoutTarget,

    middleware:
      page.middleware,

    assets:
      page.assets,

    modules:
      page.modules,

    regions:
      page.regions,

    morph:
      page.morph,

    preserveScroll:
      page.preserveScroll,

    titleStrategy:
      page.titleStrategy,

    cache:
      page.cache,

    prefetch:
      page.prefetch,

    security:
      page.security,

    /*
     * Layout compatibility belongs to the
     * corresponding layout definition.
     */
    layoutVersion:
      DocumentationLayout.version,

    layoutKey:
      DocumentationLayout.compatibilityKey,

    layoutAssets:
      DocumentationLayout.assets,
  },
)
  .name(
    page.id,
  );



  const title =
  'Introduction to RawNode';

Router.spa(
  '/docs/1.x/introductions',
  'docs.introduction',
  {
    /*
     * SDSPA page/manifest identity.
     */
    name:
      'docs.introduction',

    /*
     * This is the Router.spa() equivalent
     * of calling res.docs().
     *
     * Use "docs", not "markdown", when you
     * want the specialized documentation
     * Markdown pipeline.
     */
    format:
      'docs',

    /*
     * This is equivalent to the second
     * argument of:
     *
     * res.docs(view, data, options)
     */
    props: {
      title,
    },

    /*
     * This controls the SDSPA document title.
     */
    title,

    /*
     * Reuse the ready-made application
     * layout definition.
     */
    layout:
      DocumentationLayout.view,

    target:
      DocumentationLayout.pageTarget,

    layoutTarget:
      DocumentationLayout.target,

    layoutVersion:
      DocumentationLayout.version,

    layoutKey:
      DocumentationLayout.compatibilityKey,

    /*
     * These are layout-owned assets.
     */
    layoutAssets:
      DocumentationLayout.assets,

    /*
     * These are the layout regions that may
     * participate in the navigation response.
     */
    regions:
      DocumentationLayout.regions,

    /*
     * Empty in your current layout, but this
     * lets the route inherit them automatically
     * when you add layout modules later.
     */
    modules:
      DocumentationLayout.modules,

    security:
      DocumentationLayout.security,

    morph:
      false,

    preserveScroll:
      true,

    titleStrategy:
      'server',
  },
)

/*
 * Keep this when you need the HTTP Router's
 * named-route lookup.
 */
.name('docs.introduction');



Router.get('/stream', (req, res) => {
    return res.streamView('index');
}).middleware('web')

/* -------------------------------------------------------------------------- */
/* Chat                                                                       */
/* -------------------------------------------------------------------------- */


// import "./chat.js";

/* -------------------------------------------------------------------------- */
/*  Documentation                                                             */
/* -------------------------------------------------------------------------- */

import "./docs.js";

import "./dashboard.js";
import "./spa.js";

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

// import "./account.js";
// import './ws-smoke.js';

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

Router.get('/lab', (req, res) => {
    res.streamView('lab.index');
}).middleware('auth').name('lab.fallback');
Router.get('/lab', (req, res) => {
    res.streamView('lab.index');
}).middleware('session').name('lab.fallback');


Router.get("/favicon.ico", (req, res) => res.status(204).send());


registerAccountSettingsSdspaRoute(Router);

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
