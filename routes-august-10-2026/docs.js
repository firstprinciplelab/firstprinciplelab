
// "use strict";

// // routes/docs.js

// import { Router } from "#Router";

// import {
//     DOCS_ROUTE_META,
//     DOCS_SHELL,
//     docsRenderOptions,
// } from "#app/Support/Sdspa/DocsShell.js";

// import DocsHomeController from "#controllers/Docs/HomeController.js";
// import DocsPageController from "#controllers/Docs/DocsPageController.js";

// import RawMongoController from "#controllers/Docs/RawMongo/RawMongoController.js";
// import RawMongoDocsController from "#controllers/Docs/RawMongoDocsController.js";
// import SdspaDocsController from "#controllers/Docs/SdspaDocsController.js";

// import registerRawMongoModelDocsRoutes from "./rawmongo-model-docs.js";

// import registerRawMongoAdminDocsRoutes from "./rawmongo-admin-docs.js";

// /* -------------------------------------------------------------------------- */
// /* Documentation                                                              */
// /* -------------------------------------------------------------------------- */

// Router.group(
//     {
//         prefix: "/docs/1.x",
//         name: "docs.",

//         /*
//          * Every route in this group publishes the same persistent
//          * documentation-shell identity.
//          */
//         meta: DOCS_ROUTE_META,
//     },
//     (router) => {
//         router
//             .get("/introduction", async (req, res) => {
//                 const currentPath = new URL( String(req?.url || "/docs/1.x/introduction"),"http://rawnode.local").pathname;
//                 return await res.docs(
//                     "docs.introduction",
//                     {
//                         appName: "RawNode",

//                         docsVersion: "1.x",
//                         docsBase: "/docs/1.x",
//                         docsBasePath: "/docs/1.x",

//                         docsCurrentPath: currentPath,
//                         docsCurrentDocKey: "introduction",

//                         docPath: "introduction",
//                         currentUrl: currentPath,

//                         docsLayoutVersion: DOCS_SHELL.version,
//                         docsBuildId: DOCS_SHELL.buildId,
//                         docsShellBuild: DOCS_SHELL.buildId,

//                         previousTitle: null,
//                         previousUrl: null,

//                         nextTitle: "Installation",
//                         nextUrl: "/docs/1.x/installation",
//                     },
//                     docsRenderOptions({
//                         title: "Introduction to RawNode",

//                         metadata: {
//                             page: "docs.introduction",
//                             section: "getting-started",
//                         },
//                     })
//                 );
//             })
//             .name("introduction");


//         router
//             .get("/rawmongo/collection", [
//                 RawMongoDocsController,
//                 "collection",
//             ])
//             .name("rawmongo.collection");

//         router
//             .get("/sdspa/lifecycle", [SdspaDocsController, "lifecycle"])
//             .name("sdspa.lifecycle");

//         /*
//          * Register this generic route after all specific routes.
//          */
//         router
//             .get("/:slug", [DocsPageController, "show"])
//             .name("page");
//     }
// );

// /* -------------------------------------------------------------------------- */
// /* Live                                                                       */
// /* -------------------------------------------------------------------------- */

// /* -------------------------------------------------------------------------- */
// /* Auth                                                                       */
// /* -------------------------------------------------------------------------- */

// /* -------------------------------------------------------------------------- */
// /* Account                                                                    */
// /* -------------------------------------------------------------------------- */

// Router
//     .get("/docs/1.x", [DocsHomeController, "index"])
//     .name("docs.index");

// /* -------------------------------------------------------------------------- */
// /* RawMongo root context                                                      */
// /* -------------------------------------------------------------------------- */

// Router
//     .get("/docs/1.x/rawmongo", [RawMongoController, "index"])
//     .name("docs.rawmongo.index");

// /*
//  * Root RawMongo guide pages.
//  *
//  * These Markdown files live directly under:
//  * resources/views/docs/rawmongo/*.md
//  */

// Router
//     .get("/docs/1.x/rawmongo/main-features", [
//         RawMongoController,
//         "mainFeatures",
//     ])
//     .name("docs.rawmongo.mainFeatures");

// Router
//     .get("/docs/1.x/rawmongo/quick-start", [
//         RawMongoController,
//         "quickStart",
//     ])
//     .name("docs.rawmongo.quickStart");

// Router
//     .get("/docs/1.x/rawmongo/architecture", [
//         RawMongoController,
//         "architecture",
//     ])
//     .name("docs.rawmongo.architecture");

// Router
//     .get("/docs/1.x/rawmongo/configuration", [
//         RawMongoController,
//         "configuration",
//     ])
//     .name("docs.rawmongo.configuration");

// /* -------------------------------------------------------------------------- */
// /* RawMongo dedicated submodule contexts                                      */
// /* -------------------------------------------------------------------------- */

// /*
//  * Register every dedicated child context before the generic :module route.
//  * Model and Admin each own their complete catalogue-driven route surface.
//  */
// registerRawMongoModelDocsRoutes(Router, {
//     version: "1.x",
//     basePath: "/docs/1.x/rawmongo/model",
//     expectedCount: 20,
// });

// registerRawMongoAdminDocsRoutes(Router, {
//     version: "1.x",
//     basePath: "/docs/1.x/rawmongo/admin",
//     includeLanding: true,
//     expectedCount: 23,
// });

// /*
//  * Other future dedicated submodule registrars belong here, for example:
//  *
//  * registerRawMongoGridFsDocsRoutes(...)
//  */

// /* -------------------------------------------------------------------------- */
// /* RawMongo generic primitive landing                                         */
// /* -------------------------------------------------------------------------- */

// /*
//  * This route is only for actual primitive submodule landing pages, such as:
//  *
//  * /rawmongo/model
//  * /rawmongo/gridfs
//  *
//  * Keep it after every static, root, and deeply nested RawMongo route.
//  */
// Router
//     .get("/docs/1.x/rawmongo/:module", [
//         RawMongoController,
//         "submodule",
//     ])
//     .name("docs.rawmongo.submodule");

// export default Router;

